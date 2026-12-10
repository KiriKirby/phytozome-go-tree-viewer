# Tree viewer component documentation

This directory owns documentation for the customized Reactree viewer and the
PHgo MSA image exporter built and released by this repository.

- [Reactree viewer](reactree-viewer.md): rendering, interaction, payload adapter,
  snapshot behavior, and packaging boundaries.
- [`msaexpor`](msaexpor/README.md): architecture, settings, rendering, save state,
  advanced layout syntax, implementation history, and tests.

The Go application owns Canvas workflows, the local viewer service, and session
handoff. See the main application's
[tree integration index](https://github.com/KiriKirby/phytozome-go/tree/master/doc2/phylogenetic-tree/README.md)
and [component registry](https://github.com/KiriKirby/phytozome-go/tree/master/doc2/components/README.md).
