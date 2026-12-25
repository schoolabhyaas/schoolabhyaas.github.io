# School Abhyaas

The [GitHub Pages edition](https://schoolabhyaas.github.io/) and the [school domain edition](https://schoolabhyaas.in/) use the same quiz frontend. The root files in this repository are the build served by GitHub Pages.

The GitHub Pages edition opens practice directly on GitHub Pages. When signing in, it uses the School Abhyaas sign-in service and returns to GitHub Pages with a session for this edition. Both editions use the same accounts. Quiz progress is stored per browser and address. Live room codes belong to the edition where the host created them.

The live backend and its credentials are managed separately. The GitHub Pages frontend is exported by the main project with `npm run build:pages`. The previous site files remain in repository history and the `previous-login-version` branch.
