// directive 38, addendum L3/L2 — evidence grade of a cell's operational forecast (fixed mapping, nothing here is tuned on outcomes)
//   A = tier robust AND replay «مهارت مثبت» AND (stock: lock-excluded skill > 0 and lock-excluded p < 0.10)   B = replay positive but not A   C = «شواهد ناکافی» (information only)   X = «تنزل» or stock mechanical flag (no forecast shown)   null = status not approved/trial
module.exports = function grade(c, f, status, tier) { if (!(status === 'approved' || status === 'trial')) return null; if (c.verdict === 'تنزل' || /mechanical/.test(tier || '')) return 'X';
  const nl = c.nolock; if (module.exports.mechanical(c, f)) return 'X';
  if (c.verdict !== 'مهارت مثبت در بازپخش') return 'C';
  const nlOk = f !== 'stock' || (nl && nl.hold && nl.hold.skill > 0 && nl.live && nl.live.pBetter != null && nl.live.pBetter < 0.10);
  return tier === 'robust' && nlOk ? 'A' : 'B'; };
// addendum M: the flag fires when the lock-excluded skill is ≤ 0 in EITHER the full holdout OR the 100-date replay window (the cells named in L2 fail only in the replay window)
module.exports.mechanical = (c, f) => { if (f !== 'stock' || !c.nolock) return false; const a = c.nolock.hold, b = c.nolock.live; return (a && a.skill != null && a.skill <= 0) || (b && b.skill != null && b.skill <= 0); };
