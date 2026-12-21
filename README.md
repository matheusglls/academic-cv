# Matheus Gallas-Lopes — Academic CV

Personal academic website of Matheus Gallas-Lopes, PhD, Postdoctoral Scholar at the Meta-Research Innovation Center at Stanford (METRICS), Stanford University School of Medicine.

The website presents my research interests, scholarly publications, academic background, teaching experience, honors, grants, and scientific service.

My research focuses on meta-research, translational validity, evidence synthesis, reproducibility, and open science, with a background in preclinical research, neuropharmacology, and behavioral models.

## Academic profiles

- [ORCID](https://orcid.org/0000-0001-5375-2335)
- [Google Scholar](https://scholar.google.com/citations?user=-bnP544AAAAJ)
- [Open Science Framework](https://osf.io/5k9yv)
- [GitHub](https://github.com/matheusglls)
- [Lattes](https://lattes.cnpq.br/4154743414245084)

## How the data is updated

A GitHub Action (`.github/workflows/refresh.yml`) runs `update-publications.mjs` daily. It collects outputs from OpenAlex, Crossref, bioRxiv, Europe PMC and OSF (registrations with their full contributor lists), and `build-data.mjs` classifies them, removes duplicates and merges spelling variants of coauthor names.

To fix anything by hand, edit `corrections.json`:

- `outputs`: change or hide an item, keyed by DOI or `osf.io/ID`, e.g. `"osf.io/v7cus": {"label": "Meta-research protocol"}` or `"10.17605/osf.io/xu9tv": {"hide": true}`. Fields: `type`, `label`, `title`, `year`, `venue`, `authors`, `url`, `hide`.
- `add`: items no database knows about (e.g. PROSPERO records), with `title`, `type`, `date`, `authors`, `venue`, `url`.
- `aliases`: a name spelling and the person it belongs to, e.g. `"A. P. Herrmann": "Ana Paula Herrmann"`.

`data/coauthor-review.json` lists the name variants that were merged, so they can be checked.
