# Vendored fonts

The PDF progress report embeds these fonts (Release 1 spec R32): `src/features/report/pdf-fonts.ts` imports them with `?inline`, so they load only with the PDF export's lazy chunk (R33).

| File | What it is |
|---|---|
| `Inter-Regular.ttf` | Inter 4.1 Regular, subset (below). Registered in jsPDF as family `Inter`, style `normal` |
| `Inter-SemiBold.ttf` | Inter 4.1 SemiBold, subset (below). Registered as family `Inter`, style `bold` |
| `OFL.txt` | The licence: SIL Open Font License 1.1, `LICENSE.txt` from the release zip, unchanged. The build appends it to `/third-party-licenses.txt` (`scripts/third-party-licenses.mjs`, `VENDORED_ASSETS`) |

## Source

- Project: Inter, by The Inter Project Authors (https://github.com/rsms/inter)
- Version: 4.1 (release `v4.1`; the fonts' version string reads `Version 4.001;git-9221beed3`)
- Download: https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip (33,707,794 bytes; GitHub publishes no digest for this asset)
- Files taken from the zip: `extras/ttf/Inter-Regular.ttf`, `extras/ttf/Inter-SemiBold.ttf` and `LICENSE.txt` (copied as `OFL.txt`)
- Downloaded and subset on 2026-12-08

## SHA-256

| File | SHA-256 |
|---|---|
| `Inter-4.1.zip` (release zip, not committed) | `9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e` |
| `extras/ttf/Inter-Regular.ttf` (original, not committed) | `40d692fce188e4471e2b3cba937be967878f631ad3ebbbdcd587687c7ebe0c82` |
| `extras/ttf/Inter-SemiBold.ttf` (original, not committed) | `78a843fade9d4612a5567302fb595b56976eb5fcebf4fea5a5912d638bafcde3` |
| `LICENSE.txt` = `OFL.txt` (LF line endings, as in the zip) | `262481e844521b326f5ecd053e59b98c8b2da78c8ee1bdbb6e8174305e54935a` |
| `Inter-Regular.ttf` (subset, committed) | `0959ae4d42cbdb129815d0a49b8b41d37b7989fadde46ac4bc4891c08a972da0` |
| `Inter-SemiBold.ttf` (subset, committed) | `a139899768c85e2865be44b1303ad4a061f55280048d2c0900bf0b8c2487c140` |

With `core.autocrlf=true`, a Windows checkout may write `OFL.txt` with CRLF line endings, which changes its hash there; the `.ttf` files are binary and keep their bytes.

## Subsetting

fontTools 4.28.5 (`pyftsubset`), run from the repository root, with the zip extracted to a folder outside the repository (`<extracted>`):

```bash
curl -sSL --fail -o Inter-4.1.zip https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip
sha256sum Inter-4.1.zip
unzip -q Inter-4.1.zip LICENSE.txt extras/ttf/Inter-Regular.ttf extras/ttf/Inter-SemiBold.ttf -d <extracted>

pyftsubset <extracted>/extras/ttf/Inter-Regular.ttf --unicodes="U+0020-007E,U+00A0-017F,U+2013-2014,U+2018-201D,U+2022,U+2026,U+20AC,U+2212" --layout-features="kern" --no-hinting --output-file=vendor/fonts/Inter-Regular.ttf
pyftsubset <extracted>/extras/ttf/Inter-SemiBold.ttf --unicodes="U+0020-007E,U+00A0-017F,U+2013-2014,U+2018-201D,U+2022,U+2026,U+20AC,U+2212" --layout-features="kern" --no-hinting --output-file=vendor/fonts/Inter-SemiBold.ttf
cp <extracted>/LICENSE.txt vendor/fonts/OFL.txt
```

The ranges keep Basic Latin, Latin-1 Supplement and Latin Extended-A (U+00A0–017F, which holds the Turkish letters İ ı Ş ş Ğ ğ and, with Latin-1, Ü ü Ö ö Ç ç), the en and em dashes, curly quotes, bullet, ellipsis, euro sign and minus sign. Each subset has 329 mapped characters (367 glyphs), keeps the copyright and font names (name IDs 0–6) and drops hinting. Running the same command again gives the same bytes (checked on 2026-12-08).

## Licence

The fonts are under the SIL Open Font License 1.1 (`OFL.txt`). The licence allows bundling, embedding in documents (the exported PDFs) and subsetting. "Inter" is not a Reserved Font Name, so the subsets keep the name.
