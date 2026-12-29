"""fixedinc.py: which names of the desk's panel are fixed income: funds that hold deposits and debt, and debt itself (sukuk, participation and municipal
bonds, mortgage bonds, certificates of deposit). They earn about a deposit's return and are no share purchase, so the weekly medium-term list leaves them out
(Amir, 2026-12-29; docs/MEDIUM_TERM.md). Equity, sector, leveraged, real-estate and multi-asset funds and housing-loan certificates are not fixed income.
The panel's names are fixed, so the two lists are complete for it (names from TSETMC). Should a rebuilt panel bring a new fund, its trading gives it away: on the board
of new instruments, half of its daily changes are below 0.25% (fixed-income funds 0.11 to 0.13%, housing-loan certificates 0.6%, shares more)."""
import numpy as np
FUNDS = {
    '50243708970398750': 'اطمینان', '31379272181300633': 'سپنتارود', '38845574746937458': 'ستاره', '50264175787486822': 'ترنج ثابت',
    '62708526880913292': 'ساحل', '56650067865905863': 'پایدار', '69155867302158609': 'بلد', '11540236653207133': 'اندوخته داریوش',
    '62869646049188469': 'ماکان', '56712769076499345': 'هدف', '43009306066217458': 'دامون', '44558786393585356': 'روال',
    '16582961426722208': 'آسود', '23498719713662118': 'اونیکس', '29833953891226346': 'آبی', '40582128123330360': 'آسال',
    '30150802188959856': 'نوید'}
DEBT = {
    '19926062373976914': 'صبصیر', '52505590274979682': 'دزفول', '50705217804641778': 'قم972', '18606531596412776': 'کرج97',
    '58787595073032545': 'ومدکو2', '61307421808829831': 'مشهد973', '22032778965657046': 'مراز2', '29044180429960918': '(1)کشاورز',
    '31529522299202767': '(2)کشاورز', '26334665207205408': 'گولان', '26890571579123884': 'صخابر', '27741038536131458': 'قم973',
    '7558856684488892': 'قم971', '19144924610135716': 'گلگهر1', '40160367401651594': 'مشهد972', '51898230262716268': 'رهن9704',
    '16046474774547470': 'صبا1404', '39801771451196931': 'جوپار99', '65372898104738885': 'کرمان00'}
BOARD, CALM, LOOK = 'بازار ابزارهای نوین مالی', 0.0025, 60


def mask(codes, meta, ret, end=None):
    """Boolean per name. ret: daily returns (sessions x names, NaN without a trade); end: last session used by the trading rule, None for the newest."""
    o = np.array([str(c) in FUNDS or str(c) in DEBT for c in codes]); R = ret if end is None else ret[:end + 1]
    for j in np.where(~o & np.array([str(b).startswith(BOARD) for b in meta[:, 2]]))[0]:
        x = np.abs(R[-400:, j]); x = x[np.isfinite(x)][-LOOK:]; o[j] = len(x) >= 10 and float(np.median(x)) <= CALM
    return o
