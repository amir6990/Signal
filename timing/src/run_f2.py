import pickle, sys, json, time, numpy as np, f1, f2
pool, h = sys.argv[1], int(sys.argv[2]); keys = f1.IR if pool == 'iran' else f1.GL; t = time.time()
A, F, _ = pickle.load(open('/tmp/feat.pkl', 'rb')); out, Y, B = f2.run(A, F, keys, h); pickle.dump((out, Y, B), open(f'/tmp/f2_{pool}_{h}.pkl', 'wb')); print(pool, h, round(time.time() - t))
