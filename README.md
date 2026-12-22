# Abhyaas

The current public, role-based Abhyaas quiz website is available at [Abhyaas](https://schoolabhyaas.in/). The custom domain is active. The original oddwhale URL remains available.

## Source

The `web/` directory contains the public frontend from the latest published version, including the question bank, styles, role picker, progress screens and mobile layout. The Admin verification and shared Live Quiz rooms require the separately hosted server. The Admin password and signing secrets are never included here.

GitHub Pages uses the root redirect to open the complete running application. Directly serving the frontend from the `web/` directory without its server will not provide the Admin and Live Quiz endpoints. Changes to these files must be deployed to the application host to appear on the live website.

The original login-based version is preserved on branch `previous-login-version`. Browser-local data belongs to the site origin where it was saved; switching domains creates a separate local storage area.
