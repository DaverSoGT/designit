/**
 * The axe-core engine as text, for `designit check a11y`. The sources import
 * it as `?raw` (what vite understands in the tests); the `raw` plugin of
 * scripts/build-cli.mjs embeds it in dist-cli/designit.js, so the installed
 * command has no run-time dependency on axe-core and never fetches it.
 * axe-core is MPL-2.0 licensed: see THIRD_PARTY_NOTICES.md.
 */
import axeSource from "axe-core/axe.min.js?raw";

export default axeSource;
