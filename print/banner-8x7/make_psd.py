"""Assemble the rendered layers into a layered Photoshop file (one layer per design element)."""
import sys, os
from PIL import Image
from psd_tools import PSDImage
from psd_tools.api.layers import PixelLayer
from psd_tools.constants import Compression

Image.MAX_IMAGE_PIXELS = None
out = sys.argv[1] if len(sys.argv) > 1 else 'out'
full = Image.open(os.path.join(out, 'AD-Engineering-banner-8x7ft.png')).convert('RGB')
W, H = full.size

psd = PSDImage.new('RGB', (W, H), color=(255, 255, 255))
names = [('ceiling', 'Ceiling photos (top-left)'), ('gutter', 'Gutter photos (bottom-right)'),
         ('band', 'Diagonal band'), ('logo', 'Logo card'), ('labels', 'Section labels'),
         ('footer', 'Footer - text & phone numbers')]
bg = Image.new('RGBA', (W, H), (255, 255, 255, 255))
psd.append(PixelLayer.frompil(bg, psd, 'Background (white)', 0, 0, compression=Compression.RLE))
for key, name in names:
    im = Image.open(os.path.join(out, 'layers', key + '.png')).convert('RGBA')
    box = im.getbbox()                      # store only the painted area of each layer
    if not box:
        continue
    psd.append(PixelLayer.frompil(im.crop(box), psd, name, box[1], box[0], compression=Compression.RLE))
psd.save(os.path.join(out, 'AD-Engineering-banner-8x7ft.psd'))
print('PSD', W, H, len(list(psd)), 'layers')
