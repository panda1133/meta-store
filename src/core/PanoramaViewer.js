import * as THREE from 'three';

const DEFAULTS = {
  fov: 75,
  minFov: 30,
  maxFov: 90,
  autoRotateSpeed: 0.3,
  dampingFactor: 0.08,
  rotateSpeed: -0.25,
  sphereRadius: 500,
};

export default class PanoramaViewer {
  #container;
  #renderer;
  #scene;
  #camera;
  #sphere;
  #texture;
  #rafId;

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

  // Settings
  #autoRotate = false;
  #autoRotateSpeed;
  #dampingFactor;
  #rotateSpeed;
  #fov;
  #minFov;
  #maxFov;

  // Gyroscope
  #gyroEnabled = false;
  #gyroAlpha = 0;
  #gyroBeta = 0;
  #gyroGamma = 0;
  #gyroQuat = new THREE.Quaternion();
  #gyroEuler = new THREE.Euler();

  // VR mode
  #vrEnabled = false;
  #vrLeftCamera = null;
  #vrRightCamera = null;
  #vrOverlay = null;

  // Crossfade transition
  #transitioning = false;

  // Callbacks
  #onLoad = null;
  #onProgress = null;
  #onChange = null;

  constructor(container, options = {}) {
    this.#container = container;
    this.#fov = options.fov ?? DEFAULTS.fov;
    this.#minFov = options.minFov ?? DEFAULTS.minFov;
    this.#maxFov = options.maxFov ?? DEFAULTS.maxFov;
    this.#autoRotateSpeed = options.autoRotateSpeed ?? DEFAULTS.autoRotateSpeed;
    this.#dampingFactor = options.dampingFactor ?? DEFAULTS.dampingFactor;
    this.#rotateSpeed = options.rotateSpeed ?? DEFAULTS.rotateSpeed;

    this.#init();
    this.#bindEvents();
  }

  #init() {
    const w = this.#container.clientWidth;
    const h = this.#container.clientHeight;

    // Scene
    this.#scene = new THREE.Scene();

    // Camera
    this.#camera = new THREE.PerspectiveCamera(this.#fov, w / h, 1, 1100);
    this.#camera.target = new THREE.Vector3(0, 0, 0);

    // Renderer
    this.#renderer = new THREE.WebGLRenderer({ antialias: true });
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.#renderer.setSize(w, h);
    this.#container.appendChild(this.#renderer.domElement);

    // Sphere (inverted for interior view)
    const geometry = new THREE.SphereGeometry(DEFAULTS.sphereRadius, 64, 40);
    geometry.scale(-1, 1, 1); // Flip normals for interior
    this.#sphere = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    this.#scene.add(this.#sphere);
  }

  #bindEvents() {
    const el = this.#renderer.domElement;

    // Pointer events (mouse + touch unified)
    el.addEventListener('pointerdown', this.#onPointerDown);
    el.addEventListener('pointermove', this.#onPointerMove);
    el.addEventListener('pointerup', this.#onPointerUp);
    el.addEventListener('pointerleave', this.#onPointerUp);

    // Wheel zoom
    el.addEventListener('wheel', this.#onWheel, { passive: false });

    // Touch pinch zoom
    el.addEventListener('touchstart', this.#onTouchStart, { passive: false });
    el.addEventListener('touchmove', this.#onTouchMove, { passive: false });

    // Resize
    window.addEventListener('resize', this.#onResize);
  }

  #onPointerDown = (e) => {
    this.#isDown = true;
    this.#pointerX = e.clientX;
    this.#pointerY = e.clientY;
    this.#container.style.cursor = 'grabbing';
  };

  #onPointerMove = (e) => {
    if (!this.#isDown) return;
    const dx = e.clientX - this.#pointerX;
    const dy = e.clientY - this.#pointerY;
    this.#targetLon += dx * 0.15;
    this.#targetLat -= dy * 0.15;
    this.#targetLat = Math.max(-85, Math.min(85, this.#targetLat));
    this.#pointerX = e.clientX;
    this.#pointerY = e.clientY;
  };

  #onPointerUp = () => {
    this.#isDown = false;
    this.#container.style.cursor = 'grab';
  };

  #onWheel = (e) => {
    e.preventDefault();
    this.#fov += e.deltaY * 0.05;
    this.#fov = Math.max(this.#minFov, Math.min(this.#maxFov, this.#fov));
    this.#camera.fov = this.#fov;
    this.#camera.updateProjectionMatrix();
    this.#notifyChange();
  };

  // Pinch zoom
  #lastTouchDist = 0;

  #onTouchStart = (e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.#lastTouchDist = Math.sqrt(dx * dx + dy * dy);
    }
  };

  #onTouchMove = (e) => {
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

  #onResize = () => {
    const w = this.#container.clientWidth;
    const h = this.#container.clientHeight;
    this.#camera.aspect = w / h;
    this.#camera.updateProjectionMatrix();
    this.#renderer.setSize(w, h);
  };

  // Animation loop
  #animate = () => {
    this.#rafId = requestAnimationFrame(this.#animate);

    if (this.#autoRotate && !this.#isDown && !this.#gyroEnabled) {
      this.#targetLon += this.#autoRotateSpeed * 0.015;
    }

    // Smooth damping (skip when gyroscope active)
    if (!this.#gyroEnabled) {
      this.#lon += (this.#targetLon - this.#lon) * this.#dampingFactor;
      this.#lat += (this.#targetLat - this.#lat) * this.#dampingFactor;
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

      // Left eye
      this.#renderer.setViewport(0, 0, halfW, h);
      this.#renderer.setScissor(0, 0, halfW, h);
      this.#renderer.render(this.#scene, this.#vrLeftCamera);

      // Right eye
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
    this.#targetLon = THREE.MathUtils.radToDeg(angle.y);
    this.#targetLat = THREE.MathUtils.radToDeg(angle.x);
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

  // === Crossfade Transition ===

  async loadPanorama(url, options = {}) {
    const useCrossfade = options.crossfade !== false;

    if (useCrossfade && this.#texture) {
      return this.#loadWithCrossfade(url);
    }

    return this.#loadDirect(url);
  }

  #loadDirect(url) {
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
          this.#sphere.material.map = texture;
          this.#sphere.material.needsUpdate = true;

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

  #loadWithCrossfade(url) {
    this.#transitioning = true;

    // Capture current view as overlay
    const canvas = this.#renderer.domElement;
    const snapshot = document.createElement('canvas');
    snapshot.width = canvas.width;
    snapshot.height = canvas.height;
    snapshot.getContext('2d').drawImage(canvas, 0, 0);
    snapshot.className = 'scene-transition-overlay';
    this.#container.appendChild(snapshot);

    // Force a render of current state
    this.#renderer.render(this.#scene, this.#camera);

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
          this.#sphere.material.map = texture;
          this.#sphere.material.needsUpdate = true;

          // Fade out overlay
          requestAnimationFrame(() => {
            snapshot.style.opacity = '0';
            setTimeout(() => {
              snapshot.remove();
              this.#transitioning = false;
              if (this.#onLoad) this.#onLoad(texture);
              resolve(texture);
            }, 500);
          });
        },
        (xhr) => {
          if (xhr.total > 0) {
            const pct = Math.round((xhr.loaded / xhr.total) * 100);
            if (this.#onProgress) this.#onProgress(pct);
          }
        },
        (err) => {
          snapshot.remove();
          this.#transitioning = false;
          reject(err);
        }
      );
    });
  }

  // === Public API ===

  start() {
    this.#animate();
  }

  stop() {
    if (this.#rafId) cancelAnimationFrame(this.#rafId);
  }

  setAutoRotate(enabled) {
    this.#autoRotate = enabled;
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

  onLoad(fn) { this.#onLoad = fn; }
  onProgress(fn) { this.#onProgress = fn; }
  onChange(fn) { this.#onChange = fn; }

  dispose() {
    this.stop();
    this.disableGyroscope();
    this.disableVR();
    window.removeEventListener('resize', this.#onResize);
    if (this.#texture) this.#texture.dispose();
    this.#sphere.geometry.dispose();
    this.#sphere.material.dispose();
    this.#renderer.dispose();
    this.#renderer.domElement.remove();
  }
}
