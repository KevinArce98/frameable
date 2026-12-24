# [0.4.0](https://github.com/KevinArce98/frameable/compare/v0.3.0...v0.4.0) (2026-12-24)

### Features

* add drawing, duplicating, keyboard selection and touch zoom ([fe65429](https://github.com/KevinArce98/frameable/commit/fe65429d0544db7814715ae7805ad483acbe7f18))
* add sortable lists, skewing, warping and inertia ([cd1584e](https://github.com/KevinArce98/frameable/commit/cd1584eb396f6e14091401942a4b7aa1970d6160))
* add useViewport and pan the canvas at the edges ([bccfa33](https://github.com/KevinArce98/frameable/commit/bccfa335a30b8f5c0844d9da98896ab3b25fa4d5))
* **core:** add flipping, axis lock and new snappers ([02ba4d2](https://github.com/KevinArce98/frameable/commit/02ba4d2eb106ef179beee94e93fd5e2521323481))
* **core:** add skew, warp, sortable list and inertia math ([5f574b5](https://github.com/KevinArce98/frameable/commit/5f574b540004019ab56a0a00df84d943ed5dc424))

# [0.3.0](https://github.com/KevinArce98/frameable/compare/v0.2.1...v0.3.0) (2026-12-22)

### Bug Fixes

* **core:** keep the anchor fixed when resizing against a grid or bounds ([8b6a02d](https://github.com/KevinArce98/frameable/commit/8b6a02db2662ba08ae2caf45184974ae2c8a6de8))
* **react:** correct surface measurement and interrupted interactions ([e11212a](https://github.com/KevinArce98/frameable/commit/e11212a661fee41efb071b75b9b42ff065d56bb1))
* resolve CommonJS types for require consumers ([f42c6ab](https://github.com/KevinArce98/frameable/commit/f42c6abdb885bc97b50c3e5ae6e89e42fdd3080e))

### Features

* **core:** add equal spacing, bounds snapping, align, distribute and pinch ([7466589](https://github.com/KevinArce98/frameable/commit/7466589d073ab2b23ebc29387d862fea90268b3d))
* **react:** add pinch gestures, announcements, guides and keyboard transactions ([61efbfc](https://github.com/KevinArce98/frameable/commit/61efbfcfeba61f9b0c2e856177903f8aca6152a1))
* **vue:** add Vue 3 bindings ([e6d37ec](https://github.com/KevinArce98/frameable/commit/e6d37ec6598f5c1e97d59a3164b22a05e5bd17cc))

## [0.2.1](https://github.com/KevinArce98/frameable/compare/v0.2.0...v0.2.1) (2026-10-07)


### Bug Fixes

* **core:** extend snap guides across every aligned frame ([d181b93](https://github.com/KevinArce98/frameable/commit/d181b938cd5646369f97273f37f417cf99289368))

# [0.2.0](https://github.com/KevinArce98/frameable/compare/v0.1.0...v0.2.0) (2026-10-07)


### Bug Fixes

* **core:** fit sheared group members to their stretched axis ([97dc61f](https://github.com/KevinArce98/frameable/commit/97dc61f59ce1e07605b19633656cb2051a824536))
* **react:** lock group aspect ratio when a non-uniform scale is lossy ([3a32492](https://github.com/KevinArce98/frameable/commit/3a32492ced3a619fd19725df930c09b798458134))
* **react:** resolve frameable-core from source in tests ([e66c6bb](https://github.com/KevinArce98/frameable/commit/e66c6bb09c161d52849905f1de9fec4898ae1874))


### Features

* **core:** add snapToFrames, group transforms and selection helpers ([3716a75](https://github.com/KevinArce98/frameable/commit/3716a75dc69d2936ce74cf1dffb3f720c9827d81))
* **react:** add useSelection, useGroup and Transformer ([dd8f222](https://github.com/KevinArce98/frameable/commit/dd8f222bd8be2a5f43ff4dea8e663d0449131101))

# Changelog

## 0.1.0 (2026-09-06)

### Features

* **core:** pure geometry for move, resize, rotate, viewport matrices, snapping and bounds
* **react:** `Surface` and `useFrame` with pointer and keyboard transactions
* **demo:** dark canvas with zoom, pan, CSS zoom on the parent, grid snapping and a live frame inspector
