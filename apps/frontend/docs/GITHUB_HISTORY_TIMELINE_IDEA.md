# GitHub history timeline — deferred idea

Status: preserved for later; not implemented. Discussed 26 November 2026.

Add a History subpage within GitHub: a horizontal repository timeline inspired by connected paths and compact nodes. Provide commit nodes, branch lanes, curved parent connections, merge junctions, a date grid, panning, zoom, fit view, jump to latest, and a small overview navigator. Selecting a commit opens the shared details drawer.

Use DevUP typography, thin borders, neutral surfaces, shared controls/tooltips/drawers, and blue/violet/pink branch colors. Selection gets a restrained glow. Support light/dark modes, keyboard navigation, reduced motion, and a mobile list alternative.

Current APIs expose paginated commit SHA/message/author/date/GitHub URL and branch names/tip SHAs. A chronological timeline can use these fields, with explicit loaded-history coverage. They do not provide enough information for an accurate branch-and-merge graph.

Backend prerequisites for the full graph:

- Parent SHAs for each commit, including multiple parents for merges.
- Reachable history for the branches displayed and explicit coverage/pagination boundaries.
- Efficient date-range/history loading; the current commits endpoint accepts page/limit only.
- Commit details, changed files, and diffs if included in the details drawer.

Do not infer parent or merge relationships from commit messages. Keep chronology distinct from ancestry, preserve true relationships, and clearly mark unloaded history.

Resume after the language rollout or when the backend graph contract is available. No backend or frontend implementation is authorized by this note alone.
