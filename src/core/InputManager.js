import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../config.js';
import { clamp } from '../utils/math.js';

/**
 * Captures keyboard and canvas-normalized pointer input with per-frame edge triggers.
 */
export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keysDown = new Set();
    this.keysJustPressed = new Set();
    this.mouseButtonsDown = new Set();
    this.mouseJustPressed = new Set();
    this.wheelDelta = 0;
    this.mouse = { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onMouseMove = this._handleMouseMove.bind(this);
    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onMouseUp = this._handleMouseUp.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onContextMenu = (e) => e.preventDefault();
    this._onBlur = this._handleBlur.bind(this);
    this._onVisibilityChange = () => {
      if (document.hidden) this.clearInputs();
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    canvas.addEventListener('mousemove', this._onMouseMove);
    canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this._onContextMenu);
  }

  _handleKeyDown(e) {
    const code = e.code;
    const tag = e.target?.tagName;
    const isFormField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (!isFormField && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown', 'Home', 'End'].includes(code)) {
      e.preventDefault();
    }
    if (!e.repeat && !this.keysDown.has(code)) {
      this.keysJustPressed.add(code);
    }
    this.keysDown.add(code);
  }

  _handleKeyUp(e) {
    this.keysDown.delete(e.code);
  }

  _handleMouseMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scaleX = CANVAS_WIDTH / rect.width;
    const scaleY = CANVAS_HEIGHT / rect.height;
    this.mouse.x = clamp((e.clientX - rect.left) * scaleX, 0, CANVAS_WIDTH);
    this.mouse.y = clamp((e.clientY - rect.top) * scaleY, 0, CANVAS_HEIGHT);
  }

  _handleMouseDown(e) {
    this._handleMouseMove(e);
    if (!this.mouseButtonsDown.has(e.button)) {
      this.mouseJustPressed.add(e.button);
    }
    this.mouseButtonsDown.add(e.button);
  }

  _handleMouseUp(e) {
    this.mouseButtonsDown.delete(e.button);
  }

  _handleWheel(e) {
    const scrollableModal = e.target?.closest?.('.modal-card');
    if (scrollableModal && scrollableModal.scrollHeight > scrollableModal.clientHeight) {
      return;
    }
    e.preventDefault();
    if (e.target === this.canvas || e.target?.closest?.('#hud-overlay')) {
      if (e.deltaY < 0) this.wheelDelta += 1;
      else if (e.deltaY > 0) this.wheelDelta -= 1;
    }
  }

  _handleBlur() {
    this.clearInputs();
  }

  clearInputs() {
    this.keysDown.clear();
    this.keysJustPressed.clear();
    this.mouseButtonsDown.clear();
    this.mouseJustPressed.clear();
    this.wheelDelta = 0;
  }

  isKeyDown(code) {
    return this.keysDown.has(code);
  }

  wasKeyPressed(code) {
    return this.keysJustPressed.has(code);
  }

  isMouseDown(button = 0) {
    return this.mouseButtonsDown.has(button);
  }

  wasMousePressed(button = 0) {
    return this.mouseJustPressed.has(button);
  }

  getWheelStep() {
    if (this.wheelDelta > 0) return 1;
    if (this.wheelDelta < 0) return -1;
    return 0;
  }

  getMovementVector() {
    let x = 0;
    let y = 0;
    if (this.isKeyDown('KeyW') || this.isKeyDown('ArrowUp')) y -= 1;
    if (this.isKeyDown('KeyS') || this.isKeyDown('ArrowDown')) y += 1;
    if (this.isKeyDown('KeyA') || this.isKeyDown('ArrowLeft')) x -= 1;
    if (this.isKeyDown('KeyD') || this.isKeyDown('ArrowRight')) x += 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  endFrame() {
    this.keysJustPressed.clear();
    this.mouseJustPressed.clear();
    this.wheelDelta = 0;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this.canvas.removeEventListener('mousemove', this._onMouseMove);
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
  }
}
