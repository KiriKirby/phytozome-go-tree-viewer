# phytozome GO tree viewer

This repository owns the customized Reactree browser viewer and PHgo's MSA PDF
export module. The main application embeds versioned static assets from the
component's GitHub Releases; Go orchestration and Canvas session contracts stay
in [`phytozome-go`](https://github.com/KiriKirby/phytozome-go).

## Build

Use Node.js and npm, then run:

```sh
npm ci
npm test
npm run build
npm run build -- --config vite.msaexpor.config.js
npm run package:release
```

The viewer is written to `dist/`; the MSA PDF module is written to
`dist-msaexpor/`; `npm run package:release` assembles the complete Release tree
under `dist-release/`, including the MSA exporter UI and PDF module.
`npm run test`
applies the required Reactree compatibility patches to the installed package
before running viewer regressions.

The File ribbon's Analysis > Details command is driven by
`payload.metadata.analysis_details`; it presents and copies the complete
computation audit produced by the PHgo application.

`vite.config.js` uses this repository's `assets/phgo-icon.png`; it does not
depend on a checkout of the application repository.

## Documentation

- [Documentation index](docs/README.md)
- [Reactree viewer architecture and behavior](docs/reactree-viewer.md)
- [`msaexpor` design and contracts](docs/msaexpor/README.md)

The PHgo source, build, UI, and export contracts for this component are
maintained here. The main application owns Canvas/session orchestration and the
local service API; those integration boundaries are indexed in the
[main application's tree documentation](https://github.com/KiriKirby/phytozome-go/tree/master/doc2/phylogenetic-tree/README.md).

## Provenance and license

PHgo-authored viewer integration and MSA export code is covered by the
repository's CPAL-1.0 license. Reactree and npm dependencies retain their own
upstream licenses; they are not relicensed by this repository.
