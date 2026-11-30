export interface PauseMenuCallbacks {
  onResume: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  onRestartCheckpoint: () => void;
  onReturnMainMenu: () => void;
  onUiSound: () => void;
}

export class PauseMenu {
  public readonly element: HTMLElement;

  constructor(parent: HTMLElement, private readonly callbacks: PauseMenuCallbacks) {
    this.element = document.createElement('div');
    this.element.id = 'pause-menu';
    this.element.className = 'screen-overlay pause-menu hidden';

    this.element.innerHTML = `
      <div class="modal-card pause-card">
        <div class="facility-badge">运行已挂起</div>
        <h2 class="modal-title">值班暂停</h2>
        <nav class="menu-nav" aria-label="暂停菜单">
          <button type="button" class="menu-btn primary-btn" id="btn-pause-resume">继续值班</button>
          <button type="button" class="menu-btn" id="btn-pause-settings">设置</button>
          <button type="button" class="menu-btn" id="btn-pause-controls">操作说明</button>
          <button type="button" class="menu-btn" id="btn-pause-checkpoint">回到检查点</button>
          <button type="button" class="menu-btn danger-outline-btn" id="btn-pause-mainmenu">返回主菜单</button>
        </nav>
      </div>
    `;

    parent.appendChild(this.element);

    this.element.querySelector('#btn-pause-resume')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onResume();
    });

    this.element.querySelector('#btn-pause-settings')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onOpenSettings();
    });

    this.element.querySelector('#btn-pause-controls')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onOpenControls();
    });

    this.element.querySelector('#btn-pause-checkpoint')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onRestartCheckpoint();
    });

    this.element.querySelector('#btn-pause-mainmenu')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onReturnMainMenu();
    });
  }

  show(): void {
    this.element.classList.remove('hidden');
  }

  hide(): void {
    this.element.classList.add('hidden');
  }

  isVisible(): boolean {
    return !this.element.classList.contains('hidden');
  }
}
