//! The state of the bench as bytes. The layout is in `packages/protocol/src/frame.ts`.

use crate::bench::Bench;

const MAGIC: u32 = 0x3146_424c;
const PLAYING: u8 = 1;
const BACKWARD: u8 = 2;

impl Bench {
    /// The state now, or nothing without a circuit.
    pub fn frame(&mut self) -> Option<Vec<u8>> {
        self.watch_status();
        let running = self.running.as_mut()?;
        let mut floats = Vec::new();
        let (nets, readings) = running.averages.write(
            &mut running.view,
            &running.sim,
            self.transport.speed,
            &mut floats,
        );
        let columns = self.probes.write_taps(&running.sim, &mut floats);

        self.sequence = self.sequence.wrapping_add(1);
        let (start, end) = running.sim.history();
        let transport = &self.transport;
        let mut out = Vec::with_capacity(64 + 4 * floats.len());
        out.extend(MAGIC.to_le_bytes());
        out.extend(self.sequence.to_le_bytes());
        for value in [running.sim.time(), start, end, transport.speed, transport.achieved] {
            out.extend(value.to_le_bytes());
        }
        let playing = if transport.playing { PLAYING } else { 0 };
        let backward = if transport.backward { BACKWARD } else { 0 };
        out.extend([playing | backward, 0]);
        out.extend(self.status_revision.to_le_bytes());
        for count in [nets, readings, columns] {
            out.extend((count as u32).to_le_bytes());
        }
        out.extend(floats.iter().flat_map(|v| v.to_le_bytes()));
        self.probes.write_scopes(&running.sim, &mut out);
        Some(out)
    }
}
