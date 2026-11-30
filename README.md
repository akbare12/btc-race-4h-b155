# Apex-Ultra V8 V151 — BTC race bot (btc-race-4h-20261129-1500)

Apex-Ultra V8 five-layer BTC scalp race bot for the 4h race: L1 anti-chop gate (range + Kaufman efficiency), L2 trend plus pure-liquidity filter (EMA 17/41, ROC(35) >= 48, pureL +8 over 22 bars, anti-chase ROC(10) < 77), L3 per-bar scale-in in $300 tranches to a $1000 target, L4 initial stop -130 bps with trailing stop 180 bps armed at +30 bps, and L5 quota engine with a $192.50 micro-probe while filled trades are under 20.

Grade-local numbers are filled in after the local grade run below; the dev window is only a gate and the live 4h race decides the final rank.

Probe gate: the micro-probe runs only while filled trades are under 20 and never blocks trend entry, which is checked first in the flat branch. Sell-all always uses the full held quantity and sub-$1 positions count as flat.
