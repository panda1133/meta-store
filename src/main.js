import PanoramaViewer from './core/PanoramaViewer.js';
import HotspotManager from './core/HotspotManager.js';
import SceneLoader from './core/SceneLoader.js';

const SCENE_GROUPS = [
  {
    name: '默认',
    scenes: [
      {
        id: 'scene-dining',
        title: '堂食',
        cubeBasePath: '/textures/cube-dining',
        imageUrl: '/textures/pano-dining.jpg',
        thumbUrl: '/textures/thumb-dining.jpg',
        initialView: { lon: 0, lat: 0 },
        hotspots: [
          {
            id: 'hs-to-kitchen',
            title: '前往后厨',
            type: 'scene',
            targetScene: 'scene-kitchen',
            position: { x: -250, y: 0, z: 433 },
          },
        ],
      },
      {
        id: 'scene-kitchen',
        title: '后厨',
        cubeBasePath: '/textures/cube-kitchen',
        imageUrl: '/textures/pano-kitchen.jpg',
        thumbUrl: '/textures/thumb-kitchen.jpg',
        initialView: { lon: 180, lat: 0 },
        hotspots: [
          {
            id: 'hs-to-dining',
            title: '返回堂食',
            type: 'scene',
            targetScene: 'scene-dining',
            position: { x: 250, y: 0, z: -433 },
          },
        ],
      },
    ],
  },
];

const DEMO_SCENES = SCENE_GROUPS.flatMap(g => g.scenes);

class App {
  #viewer;
  #hotspotManager;
  #sceneLoader;
  #currentAudioEl = null;
  #bgMusic = null;
  #musicPlaying = false;
  #fakeProgressTimer = null;
  #fakeProgress = 0;
  #hasShownGuide = false;
  #loadStartTime = 0;

  constructor() {
    const container = document.getElementById('panorama-container');

    this.#viewer = new PanoramaViewer(container);
    this.#hotspotManager = new HotspotManager(this.#viewer, container, {
      onClick: (hs) => this.#onHotspotClick(hs),
    });

    this.#sceneLoader = new SceneLoader(this.#viewer, this.#hotspotManager);
    this.#sceneLoader.registerScenes(DEMO_SCENES);
    this.#sceneLoader.onSceneChange((id, scene) => {
      this.#updateUI(id, scene);
    });

    this.#viewer.onProgress(this.#onProgress);
    this.#viewer.onChange(this.#onViewerChange);
    this.#setupControls();
    this.#buildSceneNavigator();
    this.#viewer.start();

    this.#showLoading();
    this.#sceneLoader.loadScene(DEMO_SCENES[0].id);
  }

  #onHotspotClick(hotspot) {
    if (hotspot.type === 'scene' && hotspot.targetScene) {
      this.#showLoading();
      this.#sceneLoader.loadScene(hotspot.targetScene);
    }
  }

  // Fake progress for when Content-Length is unavailable
  #startFakeProgress() {
    this.#fakeProgress = 0;
    this.#loadStartTime = Date.now();
    if (this.#fakeProgressTimer) clearInterval(this.#fakeProgressTimer);
    this.#fakeProgressTimer = setInterval(() => {
      if (this.#fakeProgress < 90) {
        this.#fakeProgress += (90 - this.#fakeProgress) * 0.08;
        this.#updateProgressBar(Math.round(this.#fakeProgress));
      }
    }, 100);
  }

  #stopFakeProgress() {
    if (this.#fakeProgressTimer) {
      clearInterval(this.#fakeProgressTimer);
      this.#fakeProgressTimer = null;
    }
  }

  #updateProgressBar(pct) {
    const fill = document.getElementById('loading-bar-fill');
    const text = document.getElementById('loading-percent');
    if (fill) fill.style.width = `${pct}%`;
    if (text) text.textContent = `${pct}%`;
  }

  #onProgress = (pct) => {
    if (pct > 0) {
      this.#stopFakeProgress();
      this.#updateProgressBar(pct);
    }
  };

  #onViewerChange = ({ lon }) => {
    const needle = document.getElementById('compass-needle');
    if (needle) needle.style.transform = `rotate(${-lon}deg)`;
  };

  #showLoading() {
    this.#loadStartTime = Date.now();
    const overlay = document.getElementById('loading-overlay');
    if (overlay) {
      overlay.classList.remove('hidden');
      this.#updateProgressBar(0);
      this.#startFakeProgress();
    }
  }

  #hideLoading() {
    this.#stopFakeProgress();
    this.#updateProgressBar(100);

    const minDisplayTime = 800;
    const elapsed = Date.now() - this.#loadStartTime;
    const remaining = Math.max(0, minDisplayTime - elapsed);

    setTimeout(() => {
      const overlay = document.getElementById('loading-overlay');
      if (overlay) overlay.classList.add('hidden');

      if (!this.#hasShownGuide) {
        this.#hasShownGuide = true;
        this.#showGestureGuide();
      }
    }, remaining);
  }

  #showGestureGuide() {
    const guide = document.getElementById('gesture-guide');
    if (!guide) return;
    guide.classList.add('visible');
    setTimeout(() => {
      guide.classList.remove('visible');
    }, 3000);

    guide.addEventListener('click', () => {
      guide.classList.remove('visible');
    }, { once: true });
  }

  #updateUI(sceneId, scene) {
    const sceneName = document.getElementById('scene-name');
    if (sceneName) sceneName.textContent = scene.title;

    document.querySelectorAll('.scene-thumb').forEach(el => {
      el.classList.toggle('active', el.dataset.sceneId === sceneId);
    });
  }

  #buildSceneNavigator() {
    const list = document.getElementById('scene-list');
    if (!list) return;

    SCENE_GROUPS.forEach(group => {
      const label = document.createElement('div');
      label.className = 'scene-group-label';
      label.textContent = group.name;
      list.appendChild(label);

      const row = document.createElement('div');
      row.className = 'scene-list-row';

      group.scenes.forEach(scene => {
        const thumb = document.createElement('div');
        thumb.className = 'scene-thumb';
        thumb.dataset.sceneId = scene.id;
        thumb.innerHTML = `
          <img src="${scene.thumbUrl}" alt="${scene.title}" loading="lazy" />
          <div class="scene-thumb-label">${scene.title}</div>
        `;
        thumb.addEventListener('click', () => {
          this.#showLoading();
          this.#sceneLoader.loadScene(scene.id);
        });
        row.appendChild(thumb);
      });

      list.appendChild(row);
    });
  }

  #setupControls() {
    // Auto-rotate
    const btnAutoRotate = document.getElementById('btn-autorotate');
    if (btnAutoRotate) {
      btnAutoRotate.addEventListener('click', () => {
        const enabled = !this.#viewer.getAutoRotate();
        this.#viewer.setAutoRotate(enabled);
        btnAutoRotate.classList.toggle('active', enabled);
        const speedCtrl = document.getElementById('speed-control');
        if (speedCtrl) speedCtrl.classList.toggle('visible', enabled);
      });
    }

    // Speed slider
    const speedSlider = document.getElementById('speed-slider');
    if (speedSlider) {
      speedSlider.addEventListener('input', (e) => {
        const speed = parseFloat(e.target.value);
        this.#viewer.setAutoRotateSpeed(speed);
        const label = document.getElementById('speed-label');
        if (label) label.textContent = `${speed.toFixed(1)}x`;
      });
    }

    // Fullscreen
    const btnFullscreen = document.getElementById('btn-fullscreen');
    if (btnFullscreen) {
      btnFullscreen.addEventListener('click', () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen();
        } else {
          document.exitFullscreen();
        }
      });
    }

    // Gyroscope
    const btnGyroscope = document.getElementById('btn-gyroscope');
    if (btnGyroscope) {
      btnGyroscope.addEventListener('click', async () => {
        if (this.#viewer.isGyroscopeEnabled()) {
          this.#viewer.disableGyroscope();
          btnGyroscope.classList.remove('active');
        } else {
          const ok = await this.#viewer.enableGyroscope();
          if (ok) {
            btnGyroscope.classList.add('active');
          } else {
            this.#showToast('设备不支持陀螺仪或权限被拒绝');
          }
        }
      });
    }

    // VR mode
    const btnVR = document.getElementById('btn-vr');
    if (btnVR) {
      btnVR.addEventListener('click', () => {
        const viewer = document.getElementById('vr-viewer');
        if (this.#viewer.isVREnabled()) {
          this.#viewer.disableVR();
          btnVR.classList.remove('active');
          viewer?.classList.remove('vr-active');
        } else {
          this.#viewer.enableVR();
          btnVR.classList.add('active');
          viewer?.classList.add('vr-active');
        }
      });
    }

    // Zoom
    const btnZoomIn = document.getElementById('btn-zoom-in');
    const btnZoomOut = document.getElementById('btn-zoom-out');
    if (btnZoomIn) btnZoomIn.addEventListener('click', () => this.#viewer.zoomIn(5));
    if (btnZoomOut) btnZoomOut.addEventListener('click', () => this.#viewer.zoomOut(5));

    // Hide loading on first load
    this.#viewer.onLoad(() => {
      this.#hideLoading();
    });

    // Share
    const btnShare = document.getElementById('btn-share');
    if (btnShare) {
      btnShare.addEventListener('click', () => this.#openShareModal());
    }

    // Back
    const btnBack = document.getElementById('btn-back');
    if (btnBack) {
      btnBack.addEventListener('click', () => {
        window.history.back();
      });
    }

    // Phone
    const btnPhone = document.getElementById('btn-phone');
    if (btnPhone) {
      btnPhone.addEventListener('click', () => {
        window.location.href = 'tel:400-123-4567';
      });
    }

    // Music
    const btnMusic = document.getElementById('btn-music');
    if (btnMusic) {
      btnMusic.addEventListener('click', () => {
        if (!this.#bgMusic) {
          this.#bgMusic = new Audio('/textures/bgm.mp3');
          this.#bgMusic.loop = true;
          this.#bgMusic.volume = 0.3;
        }
        if (this.#musicPlaying) {
          this.#bgMusic.pause();
          this.#musicPlaying = false;
          btnMusic.classList.remove('playing');
        } else {
          this.#bgMusic.play();
          this.#musicPlaying = true;
          btnMusic.classList.add('playing');
        }
      });
    }
  }

  // === Share Modal ===

  #openShareModal() {
    this.#closeShareModal();

    const url = window.location.href;
    const title = document.getElementById('scene-title')?.textContent || document.title;

    const modal = document.createElement('div');
    modal.id = 'share-modal';
    modal.className = 'share-modal';
    modal.innerHTML = `
      <div class="share-modal-backdrop"></div>
      <div class="share-modal-content">
        <div class="share-modal-header">
          <h3>分享作品</h3>
          <button class="share-modal-close">&times;</button>
        </div>
        <div class="share-modal-body">
          <div class="share-qr">
            <img src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(url)}" alt="QR Code" />
            <p class="share-qr-hint">扫码查看全景</p>
          </div>
          <div class="share-link-row">
            <input type="text" class="share-link-input" value="${url}" readonly />
            <button class="share-link-copy">复制链接</button>
          </div>
          <div class="share-platforms">
            <button class="share-platform share-wechat" data-platform="wechat">
              <svg viewBox="0 0 24 24" width="28" height="28"><path d="M9.5 4C5.36 4 2 6.69 2 10c0 1.89 1.08 3.56 2.78 4.66L4 17l2.5-1.18C7.61 16.27 8.54 16.5 9.5 16.5c.17 0 .33 0 .5-.02C9.68 15.83 9.5 15.18 9.5 14.5 9.5 10.91 12.86 8 17 8c.34 0 .67.02 1 .06C17.29 5.69 13.78 4 9.5 4zm-2.7 4.5a1 1 0 110-2 1 1 0 010 2zm5.4 0a1 1 0 110-2 1 1 0 010 2zM22 14.5c0-2.49-2.46-4.5-5.5-4.5S11 12.01 11 14.5s2.46 4.5 5.5 4.5c.74 0 1.45-.12 2.1-.33L20.5 20l-.56-1.68C21.22 17.47 22 16.07 22 14.5zm-7-1a.75.75 0 110-1.5.75.75 0 010 1.5zm3.5 0a.75.75 0 110-1.5.75.75 0 010 1.5z" fill="currentColor"/></svg>
              <span>微信</span>
            </button>
            <button class="share-platform share-weibo" data-platform="weibo">
              <svg viewBox="0 0 24 24" width="28" height="28"><path d="M10.1 18.3c-3.7.4-6.9-1.3-7.2-3.8-.3-2.5 2.5-4.9 6.2-5.3 3.7-.4 6.9 1.3 7.2 3.8.3 2.5-2.5 4.9-6.2 5.3zm6.4-10.2c-.3-.9-1.2-1.4-2.1-1.1l-.2.1c-.2.1-.4 0-.4-.2l-.1-.2c-.5-1.6-2-2.6-3.8-2.6-2.2 0-4 1.5-4 3.4 0 .4.1.8.2 1.2.1.3 0 .5-.2.6l-.3.1c-1.7.5-2.9 2-2.9 3.7 0 2.2 2.2 3.9 4.9 3.9 5.2 0 8.7-4.1 9.3-6.6.1-.3 0-.5-.2-.7l-.2-.1c-.8-.3-1.1-1.2-.8-2l.5-1.6z" fill="currentColor"/></svg>
              <span>微博</span>
            </button>
            <button class="share-platform share-qq" data-platform="qq">
              <svg viewBox="0 0 24 24" width="28" height="28"><path d="M12 2C6.48 2 2 5.82 2 10.5c0 2.34 1.05 4.48 2.8 6.05-.24.88-.9 2.35-1.8 3.45 0 0 2.6-.5 4.5-1.8.68.15 1.38.25 2.1.3 5.13 0 9-3.32 9-7.3C21 5.82 16.52 2 12 2z" fill="currentColor"/></svg>
              <span>QQ</span>
            </button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector('.share-modal-backdrop').addEventListener('click', () => this.#closeShareModal());
    modal.querySelector('.share-modal-close').addEventListener('click', () => this.#closeShareModal());

    const copyBtn = modal.querySelector('.share-link-copy');
    copyBtn?.addEventListener('click', () => {
      const input = modal.querySelector('.share-link-input');
      if (input) {
        navigator.clipboard.writeText(input.value).then(() => {
          copyBtn.textContent = '已复制';
          setTimeout(() => { copyBtn.textContent = '复制链接'; }, 2000);
        });
      }
    });

    modal.querySelectorAll('.share-platform').forEach(btn => {
      btn.addEventListener('click', () => {
        const platform = btn.dataset.platform;
        this.#shareToPlatform(platform, url, title);
      });
    });

    requestAnimationFrame(() => modal.classList.add('visible'));
  }

  #closeShareModal() {
    const modal = document.getElementById('share-modal');
    if (modal) {
      modal.classList.remove('visible');
      setTimeout(() => modal.remove(), 300);
    }
  }

  #shareToPlatform(platform, url, title) {
    const encodedUrl = encodeURIComponent(url);
    const encodedTitle = encodeURIComponent(title);
    let shareUrl = '';

    switch (platform) {
      case 'wechat':
        this.#showToast('请使用微信扫描二维码分享');
        return;
      case 'weibo':
        shareUrl = `https://service.weibo.com/share/share.php?url=${encodedUrl}&title=${encodedTitle}`;
        break;
      case 'qq':
        shareUrl = `https://connect.qq.com/widget/shareqq/index.html?url=${encodedUrl}&title=${encodedTitle}`;
        break;
    }

    if (shareUrl) window.open(shareUrl, '_blank', 'width=600,height=400');
  }

  // === Toast ===

  #showToast(message) {
    const existing = document.querySelector('.app-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'app-toast';
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('visible'));
    setTimeout(() => {
      toast.classList.remove('visible');
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  }
}

new App();
