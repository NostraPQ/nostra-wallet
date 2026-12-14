# Third-party notices

## Code

The files in `clavis/vendor/`, `web/clavis/vendor/`, `web/vendor/hashes/` and `chain-1.0.0/vendor/` are copied from the following open-source projects by Paul Miller (https://paulmillr.com). Only the import paths are changed, so browsers can load the files directly, and source map links are removed. Each project is released under the MIT licence. The original copyright headers are kept in the files, and each folder in `clavis/vendor/` holds the project's own `LICENSE`.

| Folders | Project | Version | Source | Licence |
|---|---|---|---|---|
| `clavis/vendor/post-quantum/`, `web/clavis/vendor/post-quantum/` | noble-post-quantum | 0.7.1 | https://github.com/paulmillr/noble-post-quantum | MIT |
| `chain-1.0.0/vendor/ml-kem.js` | noble-post-quantum | 0.7.1 | https://github.com/paulmillr/noble-post-quantum | MIT |
| `clavis/vendor/hashes/`, `web/clavis/vendor/hashes/`, `web/vendor/hashes/` | noble-hashes | 2.4.0 | https://github.com/paulmillr/noble-hashes | MIT |
| `clavis/vendor/curves/`, `web/clavis/vendor/curves/` | noble-curves | 2.4.0 | https://github.com/paulmillr/noble-curves | MIT |

noble-curves is included because noble-post-quantum uses its number-theoretic transform and field helpers (`abstract/fft.js`, `abstract/modular.js`, `utils.js`).

The desktop downloads made by `wallet/app/pack.sh` also carry Node.js (https://nodejs.org) with its own licence file. Node.js itself is not part of this repository.

## Fonts

The files in `web/ui/fonts/` are released under the SIL Open Font License, version 1.1 (https://openfontlicense.org). They are not covered by this repository's MIT licence.

| File | Font | Copyright | Source |
|---|---|---|---|
| `geist.woff2` | Geist | Copyright (c) 2023 Vercel, in collaboration with basement.studio | https://github.com/vercel/geist-font |
| `instrument.woff2`, `instrument-italic.woff2` | Instrument Serif | Copyright 2022 The Instrument Serif Project Authors | https://github.com/Instrument/instrument-serif |
| `schibsted.woff2` | Schibsted Grotesk | Copyright 2023 The Schibsted Grotesk Project Authors | https://github.com/schibsted/schibsted-grotesk |

## Licence texts

## noble-post-quantum

```
The MIT License (MIT)

Copyright (c) 2024 Paul Miller (https://paulmillr.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the “Software”), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## noble-hashes

```
The MIT License (MIT)

Copyright (c) 2022 Paul Miller (https://paulmillr.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the “Software”), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## noble-curves

```
The MIT License (MIT)

Copyright (c) 2022 Paul Miller (https://paulmillr.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the “Software”), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
