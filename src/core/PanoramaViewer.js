import * as THREE from 'three';

const DEFAULTS = {
  fov: 75,
  minFov: 30,
  maxFov: 90,
  autoRotateSpeed: 0.3,
  dampingFactor: 0.12,
  rotateSpeed: -0.25,
  sphereRadius: 500,
  friction: 0.95,
  autoRotateResumeDelay: 3000,
  crossfadeDuration: 600,
};

export default class PanoramaViewer {
  #container;
  #renderer;
  #scene;
  #camera;
  #sphere;
  #texture;
  #rafId;
  #lastTime = 0;

  // Render mode: 'equirect' or 'cube'
  #renderMode = 'equirect';

  // Camera control state
  #isDown = false;
  #pointerX = 0;
  #pointerY = 0;
  #lon = 0;
  #lat = 0;
  #targetLon = 0;
  #targetLat = 0;
  #phi = 0;
  #theta = 0;

  // Inertia
  #velocityLon = 0;
  #velocityLat = 0;
  #lastDx = 0;
  #lastDy = 0;
  #lastMoveTime = 0;

  // Settings
  #autoRotate = false;
  #autoRotateSpeed;
  #dampingFactor;
  #rotateSpeed;
  #fov;
  #minFov;
  #maxFov;
  #friction;

  // Auto-rotate resume
  #autoRotateResumeDelay;
  #autoRotateResumeTimer = null;
  #autoRotatePaused = false;

  // Gyroscope
  #gyroEnabled = false;
  #gyroAlpha = 0;
  #gyroBeta = 0;
  #gyroGamma = 0;
  #gyroQuat = new THREE.Quaternion();
  #gyroEuler = new THREE.Euler();
  #gyroOffsetLon = 0;
  #gyroOffsetLat = 0;

  // VR mode
  #vrEnabled = false;
  #vrLeftCamera = null;
  #vrRightCamera = null;
  #vrOverlay = null;

  // Crossfade transition
  #transitioning = false;
  #crossfadeDuration;
  #oldSphere = null;

  // Callbacks
  #onLoad = null;
  #onProgress = null;
  #onChange = null;

  // Touch state
  #touchCount = 0;

  constructor(container, options = {}) {
    this.#container = container;
    this.#fov = options.fov ?? DEFAULTS.fov;
    this.#minFov = options.minFov ?? DEFAULTS.minFov;
    this.#maxFov = options.maxFov ?? DEFAULTS.maxFov;
    this.#autoRotateSpeed = options.autoRotateSpeed ?? DEFAULTS.autoRotateSpeed;
    this.#dampingFactor = options.dampingFactor ?? DEFAULTS.dampingFactor;
    this.#rotateSpeed = options.rotateSpeed ?? DEFAULTS.rotateSpeed;
    this.#friction = options.friction ?? DEFAULTS.friction;
    this.#autoRotateResumeDelay = options.autoRotateResumeDelay ?? DEFAULTS.autoRotateResumeDelay;
    this.#crossfadeDuration = options.crossfadeDuration ?? DEFAULTS.crossfadeDuration;

    this.#init();
    this.#bindEvents();
  }

  #init() {
    const w = this.#container.clientWidth;
    const h = this.#container.clientHeight;

    this.#scene = new THREE.Scene();

    this.#camera = new THREE.PerspectiveCamera(this.#fov, w / h, 1, 1100);
    this.#camera.target = new THREE.Vector3(0, 0, 0);

    this.#renderer = new THREE.WebGLRenderer({ antialias: true });
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.#renderer.setSize(w, h);
    this.#container.appendChild(this.#renderer.domElement);

    const geometry = new THREE.SphereGeometry(DEFAULTS.sphereRadius, 64, 40);
    geometry.scale(-1, 1, 1);
    this.#sphere = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    this.#scene.add(this.#sphere);
  }

  #bindEvents() {
    const el = this.#renderer.domElement;

    el.addEventListener('pointerdown', this.#onPointerDown);
    el.addEventListener('pointermove', this.#onPointerMove);
    el.addEventListener('pointerup', this.#onPointerUp);
    el.addEventListener('pointerleave', this.#onPointerUp);
    el.addEventListener('wheel', this.#onWheel, { passive: false });
    el.addEventListener('touchstart', this.#onTouchStart, { passive: false });
    el.addEventListener('touchmove', this.#onTouchMove, { passive: false });
    el.addEventListener('touchend', this.#onTouchEnd, { passive: false });

    window.addEventListener('resize', this.#onResize);
  }

  #getSensitivity() {
    const fovFactor = this.#fov / DEFAULTS.fov;
    const screenFactor = Math.min(window.innerWidth, 1920) / 1920;
    return 0.15 * fovFactor * (0.7 + 0.3 * screenFactor);
  }

  #onPointerDown = (e) => {
    if (this.#touchCount >= 2) return;
    this.#isDown = true;
    this.#pointerX = e.clientX;
    this.#pointerY = e.clientY;
    this.#velocityLon = 0;
    this.#velocityLat = 0;
    this.#lastDx = 0;
    this.#lastDy = 0;
    this.#container.style.cursor = 'grabbing';

    this.#pauseAutoRotate();
  };

  #onPointerMove = (e) => {
    if (!this.#isDown || this.#touchCount >= 2) return;
    const dx = e.clientX - this.#pointerX;
    const dy = e.clientY - this.#pointerY;
    const sensitivity = this.#getSensitivity();

    if (this.#gyroEnabled) {
      this.#gyroOffsetLon += dx * sensitivity;
      this.#gyroOffsetLat -= dy * sensitivity;
      this.#gyroOffsetLat = Math.max(-30, Math.min(30, this.#gyroOffsetLat));
    } else {
      this.#targetLon += dx * sensitivity;
      this.#targetLat -= dy * sensitivity;
      this.#targetLat = Math.max(-85, Math.min(85, this.#targetLat));
    }

    this.#lastDx = dx;
    this.#lastDy = dy;
    this.#lastMoveTime = performance.now();
    this.#pointerX = e.clientX;
    this.#pointerY = e.clientY;
  };

  #onPointerUp = () => {
    if (!this.#isDown) return;
    this.#isDown = false;
    this.#container.style.cursor = 'grab';

    const timeSinceMove = performance.now() - this.#lastMoveTime;
    if (timeSinceMove < 80) {
      const sensitivity = this.#getSensitivity();
      this.#velocityLon = this.#lastDx * sensitivity * 0.5;
      this.#velocityLat = -this.#lastDy * sensitivity * 0.5;
    }

    this.#scheduleAutoRotateResume();
  };

  #onWheel = (e) => {
    e.preventDefault();
    this.#fov += e.deltaY * 0.05;
    this.#fov = Math.max(this.#minFov, Math.min(this.#maxFov, this.#fov));
    this.#camera.fov = this.#fov;
    this.#camera.updateProjectionMatrix();
    this.#notifyChange();
  };

  #lastTouchDist = 0;

  #onTouchStart = (e) => {
    this.#touchCount = e.touches.length;
    if (e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.#lastTouchDist = Math.sqrt(dx * dx + dy * dy);
      this.#isDown = false;
    }
  };

  #onTouchMove = (e) => {
    this.#touchCount = e.touches.length;
    if (e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const delta = this.#lastTouchDist - dist;
      this.#fov += delta * 0.1;
      this.#fov = Math.max(this.#minFov, Math.min(this.#maxFov, this.#fov));
      this.#camera.fov = this.#fov;
      this.#camera.updateProjectionMatrix();
      this.#lastTouchDist = dist;
      this.#notifyChange();
    }
  };

  #onTouchEnd = (e) => {
    this.#touchCount = e.touches.length;
  };

  #onResize = () => {
    const w = this.#container.clientWidth;
    const h = this.#container.clientHeight;
    this.#camera.aspect = w / h;
    this.#camera.updateProjectionMatrix();
    this.#renderer.setSize(w, h);
  };

  // Auto-rotate pause/resume
  #pauseAutoRotate() {
    if (this.#autoRotateResumeTimer) {
      clearTimeout(this.#autoRotateResumeTimer);
      this.#autoRotateResumeTimer = null;
    }
    if (this.#autoRotate) {
      this.#autoRotatePaused = true;
    }
  }

  #scheduleAutoRotateResume() {
    if (!this.#autoRotate || !this.#autoRotatePaused) return;
    if (this.#autoRotateResumeTimer) clearTimeout(this.#autoRotateResumeTimer);
    this.#autoRotateResumeTimer = setTimeout(() => {
      this.#autoRotatePaused = false;
      this.#autoRotateResumeTimer = null;
    }, this.#autoRotateResumeDelay);
  }

  // Animation loop
  #animate = (time) => {
    this.#rafId = requestAnimationFrame(this.#animate);

    const dt = this.#lastTime ? Math.min((time - this.#lastTime) / 16.667, 3) : 1;
    this.#lastTime = time;

    // Auto-rotate (only when not paused and not dragging)
    if (this.#autoRotate && !this.#autoRotatePaused && !this.#isDown && !this.#gyroEnabled) {
      this.#targetLon += this.#autoRotateSpeed * 0.015 * dt;
    }

    // Apply inertia when not dragging
    if (!this.#isDown && !this.#gyroEnabled) {
      if (Math.abs(this.#velocityLon) > 0.001 || Math.abs(this.#velocityLat) > 0.001) {
        this.#targetLon += this.#velocityLon * dt;
        this.#targetLat += this.#velocityLat * dt;
        this.#targetLat = Math.max(-85, Math.min(85, this.#targetLat));

        const frictionFactor = Math.pow(this.#friction, dt);
        this.#velocityLon *= frictionFactor;
        this.#velocityLat *= frictionFactor;
      }
    }

    // Smooth damping
    if (!this.#gyroEnabled) {
      const dampFactor = 1 - Math.pow(1 - this.#dampingFactor, dt);
      this.#lon += (this.#targetLon - this.#lon) * dampFactor;
      this.#lat += (this.#targetLat - this.#lat) * dampFactor;
    }

    // Spherical to cartesian
    this.#phi = THREE.MathUtils.degToRad(90 - this.#lat);
    this.#theta = THREE.MathUtils.degToRad(this.#lon);

    const target = this.#camera.target;
    target.x = DEFAULTS.sphereRadius * Math.sin(this.#phi) * Math.cos(this.#theta);
    target.y = DEFAULTS.sphereRadius * Math.cos(this.#phi);
    target.z = DEFAULTS.sphereRadius * Math.sin(this.#phi) * Math.sin(this.#theta);

    this.#camera.lookAt(target);

    // VR mode: render side by side
    if (this.#vrEnabled && this.#vrLeftCamera && this.#vrRightCamera) {
      this.#vrLeftCamera.quaternion.copy(this.#camera.quaternion);
      this.#vrRightCamera.quaternion.copy(this.#camera.quaternion);

      const w = this.#container.clientWidth;
      const h = this.#container.clientHeight;
      const halfW = Math.floor(w / 2);

      this.#renderer.setScissorTest(true);

      this.#renderer.setViewport(0, 0, halfW, h);
      this.#renderer.setScissor(0, 0, halfW, h);
      this.#renderer.render(this.#scene, this.#vrLeftCamera);

      this.#renderer.setViewport(halfW, 0, w - halfW, h);
      this.#renderer.setScissor(halfW, 0, w - halfW, h);
      this.#renderer.render(this.#scene, this.#vrRightCamera);

      this.#renderer.setScissorTest(false);
    } else {
      this.#renderer.render(this.#scene, this.#camera);
    }

    this.#notifyChange();
  };

  #notifyChange() {
    if (this.#onChange) {
      this.#onChange({
        lon: this.#lon,
        lat: this.#lat,
        fov: this.#fov,
      });
    }
  }

  // === Gyroscope ===

  #onDeviceOrientation = (e) => {
    if (!this.#gyroEnabled) return;
    this.#gyroAlpha = THREE.MathUtils.degToRad(e.alpha || 0);
    this.#gyroBeta = THREE.MathUtils.degToRad(e.beta || 0);
    this.#gyroGamma = THREE.MathUtils.degToRad(e.gamma || 0);

    this.#gyroEuler.set(this.#gyroBeta, this.#gyroAlpha, -this.#gyroGamma, 'YXZ');
    this.#gyroQuat.setFromEuler(this.#gyroEuler);

    const angle = new THREE.Euler().setFromQuaternion(this.#gyroQuat, 'YXZ');
    const baseLon = THREE.MathUtils.radToDeg(angle.y) + this.#gyroOffsetLon;
    const baseLat = THREE.MathUtils.radToDeg(angle.x) + this.#gyroOffsetLat;

    this.#targetLon = baseLon;
    this.#targetLat = Math.max(-85, Math.min(85, baseLat));
    this.#lon = this.#targetLon;
    this.#lat = this.#targetLat;
  };

  async enableGyroscope() {
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') return false;
      } catch {
        return false;
      }
    }
    this.#gyroOffsetLon = 0;
    this.#gyroOffsetLat = 0;
    this.#gyroEnabled = true;
    window.addEventListener('deviceorientation', this.#onDeviceOrientation);
    return true;
  }

  disableGyroscope() {
    this.#gyroEnabled = false;
    window.removeEventListener('deviceorientation', this.#onDeviceOrientation);
  }

  isGyroscopeEnabled() {
    return this.#gyroEnabled;
  }

  // === VR Mode ===

  enableVR() {
    if (this.#vrEnabled) return;

    const w = this.#container.clientWidth;
    const h = this.#container.clientHeight;

    const ipd = 0.032;
    this.#vrLeftCamera = this.#camera.clone();
    this.#vrLeftCamera.position.x = -ipd;
    this.#vrLeftCamera.aspect = (w / 2) / h;
    this.#vrLeftCamera.updateProjectionMatrix();

    this.#vrRightCamera = this.#camera.clone();
    this.#vrRightCamera.position.x = ipd;
    this.#vrRightCamera.aspect = (w / 2) / h;
    this.#vrRightCamera.updateProjectionMatrix();

    this.#vrOverlay = document.createElement('div');
    this.#vrOverlay.className = 'vr-split-overlay';
    this.#container.appendChild(this.#vrOverlay);

    this.#vrEnabled = true;
  }

  disableVR() {
    if (!this.#vrEnabled) return;
    this.#vrEnabled = false;
    this.#vrLeftCamera = null;
    this.#vrRightCamera = null;
    if (this.#vrOverlay) {
      this.#vrOverlay.remove();
      this.#vrOverlay = null;
    }
    this.#onResize();
  }

  isVREnabled() {
    return this.#vrEnabled;
  }

  // === Texture Loading ===

  async loadPanorama(url, options = {}) {
    const useCrossfade = options.crossfade !== false;

    if (useCrossfade && this.#texture) {
      return this.#loadWithCrossfade(url, 'equirect');
    }
    return this.#loadDirect(url, 'equirect');
  }

  async loadCubePanorama(basePath, options = {}) {
    const useCrossfade = options.crossfade !== false;
    if (useCrossfade && (this.#texture || this.#scene.background)) {
      return this.#loadWithCrossfade(basePath, 'cube');
    }
    return this.#loadDirect(basePath, 'cube');
  }

  #loadDirect(urlOrPath, mode) {
    if (mode === 'cube') {
      return this.#loadCubeDirect(urlOrPath);
    }
    return this.#loadEquirectDirect(urlOrPath);
  }

  #loadEquirectDirect(url) {
    return new Promise((resolve, reject) => {
      const loader = new THREE.TextureLoader();
      loader.load(
        url,
        (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.minFilter = THREE.LinearFilter;
          texture.magFilter = THREE.LinearFilter;

          if (this.#texture) this.#texture.dispose();
          this.#texture = texture;

          this.#scene.background = null;
          this.#sphere.visible = true;
          this.#sphere.material.map = texture;
          this.#sphere.material.needsUpdate = true;
          this.#renderMode = 'equirect';

          if (this.#onLoad) this.#onLoad(texture);
          resolve(texture);
        },
        (xhr) => {
          if (xhr.total > 0) {
            const pct = Math.round((xhr.loaded / xhr.total) * 100);
            if (this.#onProgress) this.#onProgress(pct);
          }
        },
        reject
      );
    });
  }

  #loadCubeDirect(basePath) {
    return new Promise((resolve, reject) => {
      const faces = [
        `${basePath}/px.jpg`, `${basePath}/nx.jpg`,
        `${basePath}/py.jpg`, `${basePath}/ny.jpg`,
        `${basePath}/pz.jpg`, `${basePath}/nz.jpg`,
      ];

      let loaded = 0;
      const total = 6;

      const loader = new THREE.CubeTextureLoader();
      loader.load(
        faces,
        (cubeTexture) => {
          cubeTexture.colorSpace = THREE.SRGBColorSpace;

          if (this.#texture && this.#texture.isCubeTexture) {
            this.#texture.dispose();
          } else if (this.#texture) {
            this.#texture.dispose();
          }

          this.#texture = cubeTexture;
          this.#sphere.visible = false;
          this.#scene.background = cubeTexture;
          this.#renderMode = 'cube';

          if (this.#onLoad) this.#onLoad(cubeTexture);
          resolve(cubeTexture);
        },
        (xhr) => {
          loaded++;
          const pct = Math.round((loaded / total) * 100);
          if (this.#onProgress) this.#onProgress(Math.min(pct, 99));
        },
        reject
      );
    });
  }

  #loadWithCrossfade(urlOrPath, mode) {
    this.#transitioning = true;

    const canvas = this.#renderer.domElement;
    const snapshot = document.createElement('canvas');
    snapshot.width = canvas.width;
    snapshot.height = canvas.height;
    snapshot.getContext('2d').drawImage(canvas, 0, 0);
    snapshot.className = 'scene-transition-overlay';
    this.#container.appendChild(snapshot);

    this.#renderer.render(this.#scene, this.#camera);

    const loadFn = mode === 'cube'
      ? this.#loadCubeDirect(urlOrPath)
      : this.#loadEquirectDirect(urlOrPath);

    return loadFn.then((texture) => {
      return new Promise((resolve) => {
        requestAnimationFrame(() => {
          snapshot.style.opacity = '0';
          setTimeout(() => {
            snapshot.remove();
            this.#transitioning = false;
            resolve(texture);
          }, this.#crossfadeDuration);
        });
      });
    }).catch((err) => {
      snapshot.remove();
      this.#transitioning = false;
      throw err;
    });
  }

  // === Public API ===

  start() {
    this.#animate(performance.now());
  }

  stop() {
    if (this.#rafId) cancelAnimationFrame(this.#rafId);
  }

  setAutoRotate(enabled) {
    this.#autoRotate = enabled;
    this.#autoRotatePaused = false;
  }

  getAutoRotate() {
    return this.#autoRotate;
  }

  setAutoRotateSpeed(speed) {
    this.#autoRotateSpeed = speed;
  }

  getAutoRotateSpeed() {
    return this.#autoRotateSpeed;
  }

  lookAt(lon, lat) {
    this.#targetLon = lon;
    this.#targetLat = Math.max(-85, Math.min(85, lat));
    if (!this.#gyroEnabled) {
      this.#lon = this.#targetLon;
      this.#lat = this.#targetLat;
    }
  }

  getLonLat() {
    return { lon: this.#lon, lat: this.#lat };
  }

  getFov() {
    return this.#fov;
  }

  setFov(fov) {
    this.#fov = Math.max(this.#minFov, Math.min(this.#maxFov, fov));
    this.#camera.fov = this.#fov;
    this.#camera.updateProjectionMatrix();
  }

  zoomIn(step = 5) {
    this.setFov(this.#fov - step);
  }

  zoomOut(step = 5) {
    this.setFov(this.#fov + step);
  }

  getCameraDirection() {
    const dir = new THREE.Vector3();
    this.#camera.getWorldDirection(dir);
    return dir;
  }

  getCameraPosition() {
    return this.#camera.position.clone();
  }

  getScene() {
    return this.#scene;
  }

  getCamera() {
    return this.#camera;
  }

  getRenderer() {
    return this.#renderer;
  }

  projectToScreen(worldPos) {
    const v = worldPos.clone().project(this.#camera);
    const rect = this.#renderer.domElement.getBoundingClientRect();
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
      visible: v.z < 1,
    };
  }

  isTransitioning() {
    return this.#transitioning;
  }

  getRenderMode() {
    return this.#renderMode;
  }

  onLoad(fn) { this.#onLoad = fn; }
  onProgress(fn) { this.#onProgress = fn; }
  onChange(fn) { this.#onChange = fn; }

  dispose() {
    this.stop();
    this.disableGyroscope();
    this.disableVR();
    if (this.#autoRotateResumeTimer) clearTimeout(this.#autoRotateResumeTimer);
    window.removeEventListener('resize', this.#onResize);
    if (this.#texture) this.#texture.dispose();
    this.#sphere.geometry.dispose();
    this.#sphere.material.dispose();
    this.#renderer.dispose();
    this.#renderer.domElement.remove();
  }
}
