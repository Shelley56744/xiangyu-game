import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
src, outdir = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert('RGB')).astype(int)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
H, W = r.shape
blue = (b > 170) & (b > r + 25) & (b > g - 10)
white = (r > 228) & (g > 228) & (b > 228)
skyish = blue | white
lab, n = nd.label(skyish)
top = set(np.unique(lab[0:3, :])) - {0}
sky = np.isin(lab, list(top))
# fill small holes (cloud detail, outline gaps inside clouds)
sky = nd.binary_closing(sky, iterations=2)
sky = nd.binary_fill_holes(sky) & (np.arange(H)[:, None] < H * 0.6)
# windows: light-blue glass not part of the sky, in the building band
ground = int(H * 0.72)
win = blue & ~sky
win[ground:, :] = False
lab2, n2 = nd.label(win)
sizes = nd.sum(win, lab2, range(1, n2 + 1))
keep = [i + 1 for i, s in enumerate(sizes) if s > 120]
win = np.isin(lab2, keep)
win = nd.binary_dilation(win, iterations=1)
print('sky px', sky.sum(), 'win comps', len(keep), 'win px', win.sum())
def save(mask, name, scale=2):
    a = (mask * 255).astype(np.uint8)
    m = Image.fromarray(a, 'L').resize((W // scale, H // scale), Image.BILINEAR)
    o = Image.new('LA', m.size); o.putdata([(255, v) for v in m.getdata()])
    o.save(outdir + '/' + name, optimize=True)
save(sky, 'street_sky.png'); save(win, 'street_win.png')
prev = np.asarray(Image.open(src).convert('RGB')).copy()
prev[sky] = (prev[sky] * 0.3 + np.array([30, 42, 90]) * 0.7).astype(np.uint8)
prev[win] = (prev[win] * 0.2 + np.array([255, 214, 110]) * 0.8).astype(np.uint8)
Image.fromarray(prev).resize((W // 2, H // 2)).save(outdir + '/preview.png')
