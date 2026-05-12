import * as THREE from 'three';

// Rounded square with double chevron arrows (matches justeasy.cn original)
const ARROW_SVG = `<svg viewBox="0 0 56 56" width="56" height="56" fill="none"><rect x="8" y="8" width="40" height="40" rx="8" fill="rgba(0,0,0,0.5)" stroke="rgba(255,141,45,0.8)" stroke-width="2"/><path d="M20 32l8-7 8 7" stroke="rgba(255,255,255,0.9)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 24l8-7 8 7" stroke="rgba(255,255,255,0.9)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const INFO_SVG = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="white" stroke-width="1.5"/><path d="M12 8v0M12 12v4" stroke="white" stroke-width="2" stroke-linecap="round"/></svg>`;

const IMAGE_SVG = `<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="white" stroke-width="1.5"/><circle cx="8.5" cy="8.5" r="1.5" fill="white"/><path d="M21 15l-5-5L5 21" stroke="white" stroke-width="1.5" stroke-linecap="round"/></svg>`;

const VIDEO_SVG = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="white" stroke-width="1.5"/><polygon points="10,8 16,12 10,16" fill="white"/></svg>`;

const AUDIO_SVG = `<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3z" fill="white" opacity="0.9"/><path d="M16 7.5c0 0 2 1.5 2 4.5s-2 4.5-2 4.5" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round"/><path d="M19 4c0 0 3.5 3 3.5 8S19 20 19 20" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round"/></svg>`;

const LINK_SVG = `<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round"/></svg>`;

const ICON_MAP = {
  scene: ARROW_SVG,
  info: INFO_SVG,
  image: IMAGE_SVG,
  video: VIDEO_SVG,
  audio: AUDIO_SVG,
  link: LINK_SVG,
};

export default class HotspotManager {
  #viewer;
  #hotspots = [];
  #container;
  #layer;
  #onClick;
  #activeModal = null;

  constructor(viewer, container, options = {}) {
    this.#viewer = viewer;
    this.#container = container;
    this.#onClick = options.onClick ?? (() => {});

    this.#createLayer();
    this.#viewer.onChange(() => this.#updatePositions());
  }

  #createLayer() {
    this.#layer = document.createElement('div');
    this.#layer.className = 'hotspot-layer';
    this.#container.appendChild(this.#layer);
  }

  addHotspot({ id, position, title, type = 'scene', targetScene = null, icon, imageUrl, videoUrl, audioUrl, linkUrl }) {
    const worldPos = new THREE.Vector3(position.x, position.y, position.z);

    const el = document.createElement('div');
    el.className = 'hotspot-marker';
    el.dataset.id = id;
    el.dataset.type = type;

    const svgIcon = icon || ICON_MAP[type] || INFO_SVG;

    if (type === 'scene') {
      el.innerHTML = `
        ${title ? `<div class="hotspot-label hotspot-label-top">${title}</div>` : ''}
        <div class="hotspot-hit-area hotspot-scene-hit">
          <div class="hotspot-pulse-ring hotspot-pulse-square"></div>
          <div class="hotspot-pulse-ring hotspot-pulse-square hotspot-pulse-ring-2"></div>
          <div class="hotspot-inner">${svgIcon}</div>
        </div>
      `;
    } else {
      el.innerHTML = `
        <div class="hotspot-hit-area">
          <div class="hotspot-pulse-ring"></div>
          <div class="hotspot-pulse-ring hotspot-pulse-ring-2"></div>
          <div class="hotspot-inner">${svgIcon}</div>
        </div>
        ${title ? `<div class="hotspot-label">${title}</div>` : ''}
      `;
    }

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#handleHotspotClick({ id, type, targetScene, title, imageUrl, videoUrl, audioUrl, linkUrl });
    });

    this.#layer.appendChild(el);

    const hotspot = { id, el, worldPos, type, targetScene, title, imageUrl, videoUrl, audioUrl, linkUrl };
    this.#hotspots.push(hotspot);

    return hotspot;
  }

  #handleHotspotClick(data) {
    switch (data.type) {
      case 'scene':
        this.#onClick(data);
        break;
      case 'image':
        this.#showImageModal(data);
        break;
      case 'video':
        this.#showVideoModal(data);
        break;
      case 'audio':
        this.#toggleAudio(data);
        break;
      case 'link':
        if (data.linkUrl) window.open(data.linkUrl, '_blank');
        break;
      case 'info':
      default:
        this.#onClick(data);
        break;
    }
  }

  #closeActiveModal() {
    if (this.#activeModal) {
      this.#activeModal.classList.add('closing');
      setTimeout(() => {
        this.#activeModal?.remove();
        this.#activeModal = null;
      }, 300);
    }
  }

  #showImageModal(data) {
    this.#closeActiveModal();

    const modal = document.createElement('div');
    modal.className = 'hotspot-modal hotspot-image-modal';
    modal.innerHTML = `
      <div class="hotspot-modal-backdrop"></div>
      <div class="hotspot-modal-content">
        <div class="hotspot-modal-header">
          <span class="hotspot-modal-title">${data.title || ''}</span>
          <button class="hotspot-modal-close">&times;</button>
        </div>
        <div class="hotspot-modal-body">
          <img src="${data.imageUrl}" alt="${data.title || ''}" />
        </div>
      </div>
    `;

    modal.querySelector('.hotspot-modal-backdrop').addEventListener('click', () => this.#closeActiveModal());
    modal.querySelector('.hotspot-modal-close').addEventListener('click', () => this.#closeActiveModal());

    this.#container.appendChild(modal);
    this.#activeModal = modal;
    requestAnimationFrame(() => modal.classList.add('visible'));
  }

  #showVideoModal(data) {
    this.#closeActiveModal();

    const modal = document.createElement('div');
    modal.className = 'hotspot-modal hotspot-video-modal';
    modal.innerHTML = `
      <div class="hotspot-modal-backdrop"></div>
      <div class="hotspot-modal-content hotspot-modal-content--video">
        <div class="hotspot-modal-header">
          <span class="hotspot-modal-title">${data.title || ''}</span>
          <button class="hotspot-modal-close">&times;</button>
        </div>
        <div class="hotspot-modal-body">
          <video src="${data.videoUrl}" controls autoplay playsinline></video>
        </div>
      </div>
    `;

    modal.querySelector('.hotspot-modal-backdrop').addEventListener('click', () => this.#closeActiveModal());
    modal.querySelector('.hotspot-modal-close').addEventListener('click', () => this.#closeActiveModal());

    this.#container.appendChild(modal);
    this.#activeModal = modal;
    requestAnimationFrame(() => modal.classList.add('visible'));
  }

  #audioElement = null;

  #toggleAudio(data) {
    if (this.#audioElement && !this.#audioElement.paused) {
      this.#audioElement.pause();
      this.#audioElement = null;
      return;
    }

    this.#audioElement = new Audio(data.audioUrl);
    this.#audioElement.play();
  }

  removeHotspot(id) {
    const idx = this.#hotspots.findIndex(h => h.id === id);
    if (idx === -1) return;
    this.#hotspots[idx].el.remove();
    this.#hotspots.splice(idx, 1);
  }

  clearAll() {
    this.#hotspots.forEach(h => h.el.remove());
    this.#hotspots = [];
    this.#closeActiveModal();
  }

  #updatePositions() {
    for (const h of this.#hotspots) {
      const screen = this.#viewer.projectToScreen(h.worldPos);

      if (!screen.visible) {
        h.el.style.opacity = '0';
        h.el.style.transform = 'translate(-50%, -50%) scale(0.5)';
        h.el.style.pointerEvents = 'none';
        continue;
      }

      h.el.style.opacity = '1';
      h.el.style.transform = 'translate(-50%, -50%) scale(1)';
      h.el.style.pointerEvents = 'auto';
      h.el.style.left = `${screen.x}px`;
      h.el.style.top = `${screen.y}px`;
    }
  }

  getHotspots() {
    return [...this.#hotspots];
  }
}
