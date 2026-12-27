# Security policy

## Report a vulnerability

Do not open a public issue. [Report it in private](https://github.com/KevinArce98/frameable/security/advisories/new) from the Security tab of the repository.

Say which package and version you use, what an attacker can do, and how to reproduce it.

## Supported versions

Fixes go to the latest version of `frameable`, `frameable-vue` and `frameable-core`. Older versions do not get them.

## Check what you install

GitHub Actions publishes the packages with [provenance](https://docs.npmjs.com/generating-provenance-statements): the npm page of each one links to the commit and the workflow that built it. `npm audit signatures` verifies it in your project.
