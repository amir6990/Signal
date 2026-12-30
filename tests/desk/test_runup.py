"""The letters of docs/ASSEMBLY_RUNUP.md: which event a letter is and the session it is known at (desk/runup.py events). Usage: python3 -I tests/desk/test_runup.py"""
import importlib.util as u, os
s = u.spec_from_file_location('runup', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'scripts', 'market', 'engine', 'desk', 'runup.py')); R = u.module_from_spec(s); s.loader.exec_module(R)
D = [R.L.j2g(1402, 1, 1) + R.L.dt.timedelta(i) for i in range(0, 700)]; days = [x.year * 10000 + x.month * 100 + x.day for x in D]; n = 0
def ok(c, m):
    global n
    if not c: raise SystemExit('FAIL ' + m)
    n += 1
def ev(meet, cap): e, every = R.events(meet, cap, days, ['الف', 'ب']); return sorted((t, k) for t, j, k in e if j == 0), len(every)
L = lambda k, a, i='9': ['الف', k, a, i]
ok(ev([L('i', '1402/02/01 12:59:59', '1')], [L('y', '1402/02/01 12:59:59', '1')])[0] == [(31, 'Y')], 'an annual assembly, known the same day before 13:00')
ok(ev([L('i', '1402/02/01 13:00:00', '1')], [])[0] == [(32, 'O')], 'another ordinary one, known at the next close when it is out after 13:00')
ok(ev([L('e', '1402/03/01 10:00:00')], [L('p', '1402/02/01 10:00:00')])[0][1][1] == 'C', 'extraordinary after a board proposal: a capital increase')
ok(ev([L('e', '1402/03/01 10:00:00')], [L('p', '1402/02/01 10:00:00'), L('r', '1402/02/20 10:00:00')])[0][1][1] == 'E', 'not when that increase is registered already')
ok(ev([L('e', '1403/03/01 10:00:00')], [L('p', '1402/02/01 10:00:00')])[0][1][1] == 'E', 'nor when the proposal is older than a year')
ok([k for _, k in ev([L('e', '1402/02/01 10:00:00'), L('e', '1402/03/01 10:00:00'), L('e', '1402/06/01 10:00:00')], [])[0]] == ['E', 'E'], 'a second letter of the same kind within 60 days is no new event')
ok(ev([], [L('P', '1402/02/01 10:00:00')]) == ([], 1), 'a correction is no event, yet the name has an open letter')
print('ok', n)
