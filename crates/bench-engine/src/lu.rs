//! Sparse LU factorisation specialised for circuits.
//!
//! The elimination order is chosen once ([`Plan::analyze`]) and then replayed as
//! a flat list of operations. Unknowns that no nonlinear device touches are
//! eliminated first. That part of the work depends only on the step size, so it
//! is cached, and each Newton iteration costs only as much as the nonlinear
//! core of the circuit.

/// A multiplier this large means the pivot order no longer suits the values.
const MAX_MULTIPLIER: f64 = 1e7;
/// Pivots smaller than this fraction of their column are not accepted.
const PIVOT_THRESHOLD: f64 = 0.02;

#[derive(Debug)]
pub struct Plan {
    /// Tells this order apart from any other.
    pub id: u64,
    pub n: usize,
    /// Pivots `0..linear` involve no nonlinear device.
    pub linear: usize,
    /// Value slot of each pattern entry, in the order given to `analyze`.
    pub slots: Vec<u32>,
    /// Slots `0..core` hold the nonlinear core; slot 0 absorbs ground stamps.
    pub core: usize,
    pub nslots: usize,
    /// Row to right-hand-side position. Ground is position 0.
    pub row_pos: Vec<u32>,
    /// Pivot position (1-based) to unknown.
    pub unknown_at: Vec<u32>,
    pivots: Vec<Pivot>,
    lower: Vec<Lower>,
    upper: Vec<Upper>,
    dest: Vec<u32>,
}

#[derive(Debug, Clone, Copy)]
struct Pivot {
    diag: u32,
    lower: (u32, u32),
    upper: (u32, u32),
    dest: u32,
}
#[derive(Debug, Clone, Copy)]
struct Lower {
    slot: u32,
    row: u32,
}
#[derive(Debug, Clone, Copy)]
struct Upper {
    slot: u32,
    col: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FactorError {
    /// No usable pivot. Carries the unknown that cannot be determined.
    Singular(u32),
    /// Values have moved too far from those the order was chosen for.
    Unstable,
}

impl Plan {
    /// Chooses an elimination order for an `n`-unknown system.
    ///
    /// `entries` are `(row, column)` pairs, 1-based with 0 meaning ground;
    /// `values` are representative values, and `nonlinear` marks entries that
    /// change between Newton iterations.
    pub fn analyze(
        n: usize,
        entries: &[(u32, u32)],
        values: &[f64],
        nonlinear: &[bool],
    ) -> Result<Plan, FactorError> {
        // Eliminating an unknown that many others hang on, such as a supply,
        // ties all of those together. If they are in the nonlinear core, it can
        // be cheaper to leave the unknown there too.
        let mut best = Order::choose(n, entries, values, nonlinear, usize::MAX)?;
        if best.core_work > 200 {
            for limit in [36, 16, 6] {
                if let Ok(o) = Order::choose(n, entries, values, nonlinear, limit)
                    && o.work() < best.work()
                {
                    best = o;
                }
            }
        }
        Ok(best.plan(n, entries))
    }
}

/// An elimination order and the entries it fills in.
struct Order {
    rows: Vec<usize>,
    cols: Vec<usize>,
    linear: usize,
    present: Vec<bool>,
    /// Operations per solution in the linear part and in the core.
    linear_work: usize,
    core_work: usize,
}

impl Order {
    fn work(&self) -> usize {
        self.linear_work + self.core_work
    }

    /// Picks pivots that fill in little. Linear unknowns that would fill in
    /// more than `limit` entries are left to the core.
    fn choose(
        n: usize,
        entries: &[(u32, u32)],
        values: &[f64],
        nonlinear: &[bool],
        limit: usize,
    ) -> Result<Order, FactorError> {
        let (mut linear_work, mut core_work) = (0, 0);
        let w = n + 1;
        let mut a = vec![0.0f64; w * w];
        let mut present = vec![false; w * w];
        let mut dyn_row = vec![false; w];
        let mut dyn_col = vec![false; w];
        for (e, &(r, c)) in entries.iter().enumerate() {
            let (r, c) = (r as usize, c as usize);
            if r == 0 || c == 0 {
                continue;
            }
            a[r * w + c] += values[e];
            present[r * w + c] = true;
            if nonlinear[e] {
                dyn_row[r] = true;
                dyn_col[c] = true;
            }
        }

        let mut rows: Vec<usize> = (1..=n).collect();
        let mut cols: Vec<usize> = (1..=n).collect();
        let mut row_order = Vec::with_capacity(n);
        let mut col_order = Vec::with_capacity(n);
        let mut linear = 0;
        let mut core_phase = false;
        while !rows.is_empty() {
            let mut row_count = vec![0usize; w];
            for &r in &rows {
                row_count[r] = cols.iter().filter(|&&c| present[r * w + c]).count();
            }
            let mut best: Option<(usize, f64, usize, usize)> = None;
            for &c in &cols {
                if !core_phase && dyn_col[c] {
                    continue;
                }
                let mut max = 0.0f64;
                let mut count = 0;
                for &r in &rows {
                    if present[r * w + c] {
                        max = max.max(a[r * w + c].abs());
                        count += 1;
                    }
                }
                if max == 0.0 || !max.is_finite() {
                    continue;
                }
                for &r in &rows {
                    let v = a[r * w + c].abs();
                    if (!core_phase && dyn_row[r])
                        || !present[r * w + c]
                        || v < PIVOT_THRESHOLD * max
                    {
                        continue;
                    }
                    let cost = (row_count[r] - 1) * (count - 1);
                    if !core_phase && cost > limit {
                        continue;
                    }
                    let quality = v / max;
                    if best.is_none_or(|(bc, bq, _, _)| cost < bc || (cost == bc && quality > bq)) {
                        best = Some((cost, quality, r, c));
                    }
                }
            }
            let Some((_, _, pr, pc)) = best else {
                if core_phase {
                    return Err(FactorError::Singular(cols[0] as u32));
                }
                core_phase = true;
                continue;
            };
            rows.retain(|&r| r != pr);
            cols.retain(|&c| c != pc);
            row_order.push(pr);
            col_order.push(pc);
            let below = rows.iter().filter(|&&r| present[r * w + pc]).count();
            let right = cols.iter().filter(|&&c| present[pr * w + c]).count();
            if core_phase {
                // Each Newton iteration, about two per solution, does it all.
                core_work += 2 * (below * (right + 3) + right + 8);
            } else {
                linear += 1;
                linear_work += below + right;
            }
            let inv = 1.0 / a[pr * w + pc];
            for &r in &rows {
                if !present[r * w + pc] {
                    continue;
                }
                let m = a[r * w + pc] * inv;
                for &c in &cols {
                    if present[pr * w + c] {
                        present[r * w + c] = true;
                        a[r * w + c] -= m * a[pr * w + c];
                    }
                }
            }
        }

        Ok(Order { rows: row_order, cols: col_order, linear, present, linear_work, core_work })
    }

    fn plan(self, n: usize, entries: &[(u32, u32)]) -> Plan {
        let Order { rows: row_order, cols: col_order, linear, present, .. } = self;
        let w = n + 1;
        // Number the slots: ground sink, nonlinear core, then the rest.
        let mut slot = vec![0u32; w * w];
        let mut next = 1u32;
        for pass_core in [true, false] {
            for (i, &r) in row_order.iter().enumerate() {
                for (j, &c) in col_order.iter().enumerate() {
                    let in_core = i >= linear && j >= linear;
                    if in_core == pass_core && present[r * w + c] {
                        slot[r * w + c] = next;
                        next += 1;
                    }
                }
            }
            if pass_core {
                // `core` counts the sink too.
                slot[0] = next;
            }
        }
        let core = slot[0] as usize;
        slot[0] = 0;

        let mut plan = Plan {
            id: crate::circuit::unique(),
            n,
            linear,
            slots: entries
                .iter()
                .map(|&(r, c)| if r == 0 || c == 0 { 0 } else { slot[r as usize * w + c as usize] })
                .collect(),
            core,
            nslots: next as usize,
            row_pos: vec![0; w],
            unknown_at: vec![0; w],
            pivots: Vec::with_capacity(n),
            lower: Vec::new(),
            upper: Vec::new(),
            dest: Vec::new(),
        };
        for k in 0..n {
            plan.row_pos[row_order[k]] = k as u32 + 1;
            plan.unknown_at[k + 1] = col_order[k] as u32;
        }
        for k in 0..n {
            let (pr, pc) = (row_order[k], col_order[k]);
            let l0 = plan.lower.len() as u32;
            let u0 = plan.upper.len() as u32;
            let d0 = plan.dest.len() as u32;
            for (j, &c) in col_order.iter().enumerate().skip(k + 1) {
                if present[pr * w + c] {
                    plan.upper.push(Upper { slot: slot[pr * w + c], col: j as u32 + 1 });
                }
            }
            for (i, &r) in row_order.iter().enumerate().skip(k + 1) {
                if present[r * w + pc] {
                    plan.lower.push(Lower { slot: slot[r * w + pc], row: i as u32 + 1 });
                    for &c in &col_order[k + 1..] {
                        if present[pr * w + c] {
                            plan.dest.push(slot[r * w + c]);
                        }
                    }
                }
            }
            plan.pivots.push(Pivot {
                diag: slot[pr * w + pc],
                lower: (l0, plan.lower.len() as u32),
                upper: (u0, plan.upper.len() as u32),
                dest: d0,
            });
        }
        plan
    }
}

impl Plan {
    /// Eliminates the linear pivots. The result can be reused until a linear
    /// value or the step size changes.
    pub fn factor_linear(&self, vals: &mut [f64]) -> Result<(), FactorError> {
        self.factor(vals, 0, self.linear)
    }

    /// Eliminates the nonlinear core.
    pub fn factor_core(&self, vals: &mut [f64]) -> Result<(), FactorError> {
        self.factor(vals, self.linear, self.n)
    }

    fn factor(&self, vals: &mut [f64], from: usize, to: usize) -> Result<(), FactorError> {
        let mut worst = 0.0f64;
        for (k, p) in self.pivots[from..to].iter().enumerate() {
            let d = vals[p.diag as usize];
            if d.abs() < 1e-280 || !d.is_finite() {
                return Err(FactorError::Singular(self.unknown_at[from + k + 1]));
            }
            let inv = 1.0 / d;
            vals[p.diag as usize] = inv;
            let ups = &self.upper[p.upper.0 as usize..p.upper.1 as usize];
            let mut dest = p.dest as usize;
            for l in &self.lower[p.lower.0 as usize..p.lower.1 as usize] {
                let m = vals[l.slot as usize] * inv;
                vals[l.slot as usize] = m;
                worst = worst.max(m.abs());
                for (u, &d) in ups.iter().zip(&self.dest[dest..dest + ups.len()]) {
                    vals[d as usize] -= m * vals[u.slot as usize];
                }
                dest += ups.len();
            }
        }
        if worst > MAX_MULTIPLIER {
            return Err(FactorError::Unstable);
        }
        Ok(())
    }

    /// Forward substitution through the linear pivots.
    pub fn forward_linear(&self, vals: &[f64], b: &mut [f64]) {
        self.forward(vals, b, 0, self.linear);
    }

    /// Solves for the nonlinear core. `b` must have been through
    /// [`Plan::forward_linear`]; afterwards its core part holds the solution.
    pub fn solve_core(&self, vals: &[f64], b: &mut [f64]) {
        self.forward(vals, b, self.linear, self.n);
        self.backward(vals, b, self.linear, self.n);
    }

    /// Completes the solution for the linear unknowns.
    pub fn back_linear(&self, vals: &[f64], b: &mut [f64]) {
        self.backward(vals, b, 0, self.linear);
    }

    #[inline]
    fn forward(&self, vals: &[f64], b: &mut [f64], from: usize, to: usize) {
        for (k, p) in self.pivots[from..to].iter().enumerate() {
            let y = b[from + k + 1];
            for l in &self.lower[p.lower.0 as usize..p.lower.1 as usize] {
                b[l.row as usize] -= vals[l.slot as usize] * y;
            }
        }
    }

    #[inline]
    fn backward(&self, vals: &[f64], b: &mut [f64], from: usize, to: usize) {
        for (k, p) in self.pivots[from..to].iter().enumerate().rev() {
            let mut y = b[from + k + 1];
            for u in &self.upper[p.upper.0 as usize..p.upper.1 as usize] {
                y -= vals[u.slot as usize] * b[u.col as usize];
            }
            b[from + k + 1] = y * vals[p.diag as usize];
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solves_random_sparse_systems_with_split_elimination() {
        let mut seed = 7u64;
        let mut rnd = move || {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (seed >> 33) as f64 / (1u64 << 31) as f64
        };
        for n in [1usize, 2, 5, 12, 40] {
            let mut entries = Vec::new();
            let mut values = Vec::new();
            let mut nonlinear = Vec::new();
            for r in 1..=n {
                for c in 0..=n {
                    if r == c || rnd() < 0.15 {
                        entries.push((r as u32, c as u32));
                        values.push(rnd() * 4.0 - 2.0 + if r == c { 3.0 } else { 0.0 });
                        nonlinear.push(r % 3 == 0 && c % 3 == 0);
                    }
                }
            }
            let plan = Plan::analyze(n, &entries, &values, &nonlinear).unwrap();
            let mut vals = vec![0.0; plan.nslots];
            for (s, v) in plan.slots.iter().zip(&values) {
                vals[*s as usize] += v;
            }
            let want: Vec<f64> = (0..=n).map(|i| if i == 0 { 0.0 } else { rnd() - 0.5 }).collect();
            let mut b = vec![0.0; n + 1];
            for (&(r, c), v) in entries.iter().zip(&values) {
                b[plan.row_pos[r as usize] as usize] += v * want[c as usize];
            }
            plan.factor_linear(&mut vals).unwrap();
            plan.factor_core(&mut vals).unwrap();
            plan.forward_linear(&vals, &mut b);
            plan.solve_core(&vals, &mut b);
            plan.back_linear(&vals, &mut b);
            for k in 1..=n {
                let u = plan.unknown_at[k] as usize;
                assert!((b[k] - want[u]).abs() < 1e-9, "n={n} unknown {u}");
            }
        }
    }

    #[test]
    fn names_the_undetermined_unknown() {
        let e = Plan::analyze(2, &[(1, 1), (2, 2)], &[1.0, 0.0], &[false, false]).unwrap_err();
        assert_eq!(e, FactorError::Singular(2));
    }
}
