export default class SceneLoader {
  #viewer;
  #hotspotManager;
  #scenes = new Map();
  #currentSceneId = null;
  #onSceneChange = null;

  constructor(viewer, hotspotManager) {
    this.#viewer = viewer;
    this.#hotspotManager = hotspotManager;
  }

  registerScene(sceneConfig) {
    this.#scenes.set(sceneConfig.id, sceneConfig);
  }

  registerScenes(scenes) {
    scenes.forEach(s => this.registerScene(s));
  }

  async loadScene(sceneId) {
    const scene = this.#scenes.get(sceneId);
    if (!scene) throw new Error(`Scene not found: ${sceneId}`);

    this.#hotspotManager.clearAll();

    // Pre-set camera before loading to avoid view jump
    if (scene.initialView) {
      this.#viewer.lookAt(scene.initialView.lon, scene.initialView.lat);
    }

    // Choose cube or equirect loading
    if (scene.cubeBasePath) {
      await this.#viewer.loadCubePanorama(scene.cubeBasePath);
    } else {
      await this.#viewer.loadPanorama(scene.imageUrl);
    }

    if (scene.hotspots) {
      scene.hotspots.forEach(hs => {
        this.#hotspotManager.addHotspot(hs);
      });
    }

    this.#currentSceneId = sceneId;

    if (this.#onSceneChange) {
      this.#onSceneChange(sceneId, scene);
    }
  }

  getCurrentSceneId() {
    return this.#currentSceneId;
  }

  getCurrentScene() {
    return this.#scenes.get(this.#currentSceneId);
  }

  getScenes() {
    return [...this.#scenes.values()];
  }

  onSceneChange(fn) {
    this.#onSceneChange = fn;
  }
}
