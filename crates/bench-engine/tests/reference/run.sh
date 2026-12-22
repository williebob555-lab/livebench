#!/bin/sh
# Regenerates the reference results. Needs ngspice.
set -eu
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT


NPN='.model q3904 npn(is=6.734f bf=416.4 vaf=74.03 ikf=66.78m ise=6.734f ne=1.259 br=.7371 rb=10 rc=1 cje=4.493p vje=.75 mje=.2593 cjc=3.638p vjc=.75 mjc=.3085 tf=301.2p tr=239.5n xtb=1.5 xti=3)'
OPTIONS='.options reltol=1e-5 abstol=1e-13 vntol=1e-8 chgtol=1e-16 trtol=1'

run() { # name, transient step, end, vectors; the netlist comes on stdin
    {
        echo "$1"
        cat
        echo "$OPTIONS"
        echo '.control'
        echo "tran $2 $3 0 $2"
        echo 'set wr_vecnames=0'
        echo "linearize $4"
        echo "wrdata $work/$1 $4"
        echo 'quit'
        echo '.endc'
        echo '.end'
    } > "$work/$1.cir"
    ngspice -b "$work/$1.cir" > "$work/$1.log" 2>&1 || { cat "$work/$1.log"; exit 1; }
    # Keep every n-th line: a few hundred points are enough to compare.
    awk -v n="$5" 'NR % n == 0' "$work/$1" > "$1.txt"
}

run transistor_amplifier 1u 5m 'v(4) v(5)' 10 <<EOF
V1 1 0 12
VG 22 0 sin(0 .05 1k)
RG 22 2 50
C1 2 3 1u
R1 1 3 47k
R2 3 0 10k
RC 1 4 4.7k
RE 5 0 1k
CE 5 0 10u
Q1 4 3 5 q3904
$NPN
EOF

run diode_switching 5n 20u 'v(2)' 8 <<EOF
VG 11 0 pulse(-5 5 0 20n 20n 2.48u 5u)
RG 11 1 50
D1 1 2 d4148
R 2 0 1k
C 2 0 20p
.model d4148 d(is=2.52n n=1.752 rs=.568 bv=110 ibv=1u cjo=4p vj=.75 m=.333 tt=20n)
EOF

run resonance 1u 20m 'v(2)' 40 <<EOF
VG 1 0 pulse(-1 1 0 1u 1u 4.999m 10m)
L 1 a 10m
R a 2 5
C 2 0 1u
EOF

run jfet_stage 1u 2m 'v(3) v(4)' 5 <<EOF
V1 1 0 15
VG 22 0 sin(0 .4 1k)
RG 22 2 50
RD 1 3 3.3k
RS 4 0 680
J1 3 2 4 jf
.model jf njf(vto=-1.8 beta=1.125m lambda=2.3m is=33.57f cgs=4.627p cgd=2.8p pb=.8 rd=10 rs=10)
EOF

run push_pull 1u 2m 'v(4)' 5 <<EOF
VP 1 0 12
VN 0 2 12
VG 33 0 sin(0 6 1k)
RG 33 3 50
Q1 1 3 4 qn
Q2 2 3 4 qp
RL 4 5 47.001
LL 5 0 .5m
.model qn npn(is=14.34f bf=255.9 vaf=74.03 ikf=.2847 ise=14.34f ne=1.307 br=6.092 rb=10 rc=1 cje=22.01p mje=.377 vje=.75 cjc=7.306p mjc=.3416 vjc=.75 tf=411.1p tr=46.91n)
.model qp pnp(is=650.6e-18 bf=231.7 vaf=115.7 ikf=1.079 ise=54.81f ne=1.829 br=3.563 rb=10 rc=.715 cje=19.82p mje=.3357 vje=.75 cjc=14.76p mjc=.5383 vjc=.75 tf=603.7p tr=111.3n)
EOF

run triode_stage 1u 2m 'v(3) v(4)' 5 <<EOF
V1 1 0 300
VG 22 0 sin(0 1 1k)
RG 22 2 50
RP 1 3 100k
RK 4 0 1.5k
BE e 0 v=v(3,4)/600*ln(1+exp(600*(1/100+v(2,4)/sqrt(300+v(3,4)*v(3,4)))))
RE e 0 1meg
B1 3 4 i=2*pow(max(v(e),0),1.4)/1060
B2 2 4 i=6e-4*pow(.08*ln(1+exp(v(2,4)/.08)),1.5)
C1 2 4 2.3p
C2 2 3 2.4p
C3 3 4 .9p
EOF

cat > "$work/ac.cir" <<EOF
ac
V1 1 0 12
VG 22 0 dc 0 ac 1
RG 22 2 1k
C1 2 3 1u
R1 1 3 47k
R2 3 0 10k
RC 1 4 4.7k
RE 5 0 1k
CE 5 0 10u
Q1 4 3 5 q3904
$NPN
.control
ac dec 5 10 10meg
wrdata $work/ac vm(4)
quit
.endc
.end
EOF
ngspice -b "$work/ac.cir" > "$work/ac.log" 2>&1
cp "$work/ac" transistor_ac.txt
