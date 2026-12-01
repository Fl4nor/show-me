QuickJS 2026-06-04 core files from [bellard/quickjs at 1febd3c](https://github.com/bellard/quickjs/tree/1febd3c32a91a246a452428b33020a4a5ebc2c21).
The codeload archive SHA-256 is `c9d2ee207c6f6466d2aba776bdcdc854e0765ef19f52f4fbdbaa7cc69686a601`.
The embedding build disables shared-memory atomics, which the string renderers never use. This removes the pthread dependency.
