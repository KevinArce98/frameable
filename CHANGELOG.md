# Changelog

## [1.0.0](https://github.com/KevinArce98/frameable/compare/v0.4.0...v1.0.0) (2026-12-27)

### ⚠ BREAKING CHANGES

* a click no longer sends start and end or turns isActive on, a
  held key ends its transaction on release, useSelection also reports clicks and
  keys, and TransactionKind no longer has 'select'. See docs/migration.md.
* cancel() restores a frame that glides or that a held key
  moved, zoomTo and rotationFromPointer take an options object, apply,
  identity and scaling are no longer public, Transformer has
  data-frameable-active instead of data-active, and data-frameable-ignore
  counts with any interactiveSelector. See docs/migration.md.
* getItemProps of useSelection takes the item instead of its id,
  sortable items are list items and need a list, and fourteen helpers are no
  longer public. See docs/migration.md.
* keep interactions exact, finished and in their own document
* snapToGrid snaps edges instead of sizes, items swap half way,
  distributeFrames can keep another frame in place, a disabled frame lets the
  press through, and the arrow keys pan a focused Surface. See docs/migration.md.

### Features

* add minSize to useDraw and tell which frames a guide aligns with ([8e2c606](https://github.com/KevinArce98/frameable/commit/8e2c6065d9a66417298253a4feeb8ee2592f05a0))
* add obstacles, nested frames, press and hold, and panning with one finger ([12b1928](https://github.com/KevinArce98/frameable/commit/12b19288df0fbdcb1c40f84c59010f8a738d27bb))
* add undo and redo, hit testing, constrained changes and pinch snapping ([e3aecce](https://github.com/KevinArce98/frameable/commit/e3aecce725f51e29a647335739068b9e877d4fa4))
* let a pinch and the viewport find what each finger was doing ([45b9307](https://github.com/KevinArce98/frameable/commit/45b9307f3195e9e387dedee31c9c53047771d14c))
* make snappers lazy and improve accessibility ([750162d](https://github.com/KevinArce98/frameable/commit/750162d056c732bd097b6ce39d8db51fc80fda93))
* send one shape of transaction, and only for real changes ([14e1bb8](https://github.com/KevinArce98/frameable/commit/14e1bb811f7abb140948d37169fe4ac4e0d99518))
* settle the API for 1.0 ([507d3d9](https://github.com/KevinArce98/frameable/commit/507d3d959ec0d060fafb206ddfc9aff6b5c541ec))
* settle the exports, names and props of the hooks before 1.0 ([08a8b15](https://github.com/KevinArce98/frameable/commit/08a8b15362c3ece269ff38e56ccb2ee2541822a7))
* snap edges to the grid and give the hooks more control ([4c97661](https://github.com/KevinArce98/frameable/commit/4c97661c73ecf59c59ca5212ea9057be5a5f1aa8))

### Bug Fixes

* correct interrupted drags, resizing, snapping, sorting and the release setup ([032d0c2](https://github.com/KevinArce98/frameable/commit/032d0c2aba49702708fd3e2649641408e6371d94))
* keep interactions exact, finished and in their own document ([be0a2fe](https://github.com/KevinArce98/frameable/commit/be0a2fec7bf68c32de0ff5dbf9f9356d759b16dc))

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

## 0.1.0 (2026-09-06)

### Features

* **core:** pure geometry for move, resize, rotate, viewport matrices, snapping and bounds
* **react:** `Surface` and `useFrame` with pointer and keyboard transactions
* **demo:** dark canvas with zoom, pan, CSS zoom on the parent, grid snapping and a live frame inspector
