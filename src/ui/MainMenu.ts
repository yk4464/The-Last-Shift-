export interface MainMenuCallbacks {
  onNewGame: () => void;
  onContinueGame: () => void;
  onOpenSettings: () => void;
  onResetSave: () => void;
  onCompleteIntro: () => void;
  onUiSound: () => void;
  onEnableAudio?: () => void;
}

export class MainMenu {
  public readonly loadingElement: HTMLElement;
  public readonly menuElement: HTMLElement;
  public readonly introElement: HTMLElement;
  public readonly controlsModal: HTMLElement;
  public readonly creditsModal: HTMLElement;
  public readonly errorElement: HTMLElement;

  private readonly progressBarEl: HTMLElement;
  private readonly progressTextEl: HTMLElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly resetSaveBtn: HTMLButtonElement;
  private readonly confirmResetBox: HTMLElement;
  private readonly audioStatusBtn: HTMLButtonElement;

  constructor(parent: HTMLElement, private readonly callbacks: MainMenuCallbacks) {
    // 1. Loading Screen
    this.loadingElement = document.createElement('div');
    this.loadingElement.id = 'loading-screen';
    this.loadingElement.className = 'screen-overlay loading-screen';
    this.loadingElement.innerHTML = `
      <div class="loading-box">
        <div class="facility-code">AETHER-9 生物医学研究翼楼</div>
        <h1 class="loading-title">THE LAST SHIFT</h1>
        <div class="loading-bar-track">
          <div class="loading-bar-fill" id="loading-progress-bar" style="width: 0%"></div>
        </div>
        <div class="loading-status" id="loading-status">设施系统初始化中…… 0%</div>
      </div>
    `;
    parent.appendChild(this.loadingElement);

    this.progressBarEl = this.loadingElement.querySelector('#loading-progress-bar')!;
    this.progressTextEl = this.loadingElement.querySelector('#loading-status')!;

    // 2. Main Menu
    this.menuElement = document.createElement('div');
    this.menuElement.id = 'main-menu';
    this.menuElement.className = 'screen-overlay main-menu hidden';
    this.menuElement.innerHTML = `
      <div class="menu-panel">
        <div class="menu-header">
          <div class="menu-telemetry-row">
            <span class="facility-badge">B-09 区 // 夜间安保日志 02:13 AM</span>
            <span class="rec-indicator"><span class="rec-dot"></span>CAM-01 实时画面</span>
          </div>
          <h1 class="game-title">THE LAST SHIFT</h1>
          <p class="game-tagline">第一人称心理生存恐怖</p>
          <button type="button" class="audio-status-pill" id="btn-enable-audio">
            <span class="audio-pulse-dot"></span>
            <span id="audio-status-label">点击开启恐怖主题音效</span>
          </button>
        </div>

        <nav class="menu-nav" aria-label="主菜单">
          <button type="button" class="menu-btn primary-btn" id="btn-new-game">新游戏</button>
          <button type="button" class="menu-btn" id="btn-continue" disabled>继续值班</button>
          <button type="button" class="menu-btn" id="btn-menu-settings">设置</button>
          <button type="button" class="menu-btn" id="btn-menu-controls">操作说明</button>
          <button type="button" class="menu-btn" id="btn-menu-credits">制作组</button>
          <button type="button" class="menu-btn danger-outline-btn" id="btn-reset-save">重置存档</button>
        </nav>

        <div class="confirm-reset-box hidden" id="confirm-reset-box">
          <span>确定要永久抹除已保存的检查点进度吗？</span>
          <div class="confirm-reset-actions">
            <button type="button" class="menu-btn small-btn danger-btn" id="btn-confirm-reset-save">确认抹除</button>
            <button type="button" class="menu-btn small-btn" id="btn-cancel-reset-save">取消</button>
          </div>
        </div>

        <div class="menu-footer">
          <span>状态：应急发电机离线 // 封锁闸门已锁定</span>
          <span>操作：WASD + 鼠标 | [F] 手电筒 | [E] 互动 | [G] 诱饵</span>
        </div>
      </div>
    `;
    parent.appendChild(this.menuElement);

    this.continueBtn = this.menuElement.querySelector('#btn-continue')!;
    this.resetSaveBtn = this.menuElement.querySelector('#btn-reset-save')!;
    this.confirmResetBox = this.menuElement.querySelector('#confirm-reset-box')!;
    this.audioStatusBtn = this.menuElement.querySelector('#btn-enable-audio')!;

    // 3. Intro Sequence Overlay
    this.introElement = document.createElement('div');
    this.introElement.id = 'intro-overlay';
    this.introElement.className = 'screen-overlay intro-overlay hidden';
    this.introElement.innerHTML = `
      <div class="intro-card">
        <div class="intro-timestamp">10月18日 — 凌晨 02:13:09 // AETHER-9 设施</div>
        <h2 class="intro-heading">检测到变电站故障</h2>
        <p class="intro-paragraph">
          你是夜班安保员 <b>Hale</b>。就在刚才，主变电站跳闸，
          夜间研究翼楼陷入黑暗，外围的隔离防爆闸也随之落下。
        </p>
        <p class="intro-paragraph">
          走廊尽头，09 号隔离实验室的强化亚克力刚刚碎裂。有什么东西正在黑暗中游荡——
          循着声音与光亮狩猎。
        </p>
        <p class="intro-directive">
          恢复 120V 备用发电机，查明研究人员出了什么事，取得越权凭证，然后逃出去。
        </p>
        <button type="button" class="menu-btn primary-btn" id="btn-begin-shift">进入设施 [点击或 E]</button>
      </div>
    `;
    parent.appendChild(this.introElement);

    // 4. Controls Modal
    this.controlsModal = document.createElement('div');
    this.controlsModal.id = 'controls-modal';
    this.controlsModal.className = 'screen-overlay modal-overlay hidden';
    this.controlsModal.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title">操作说明</h2>
        <div class="controls-grid">
          <div class="control-item"><kbd>W A S D</kbd><span>前进 / 后退 / 左右平移</span></div>
          <div class="control-item"><kbd>鼠标 / 方向键</kbd><span>环顾四周</span></div>
          <div class="control-item"><kbd>Shift</kbd><span>冲刺（消耗体力，动静大）</span></div>
          <div class="control-item"><kbd>Ctrl / C</kbd><span>蹲下（安静移动，降低身形）</span></div>
          <div class="control-item"><kbd>E</kbd><span>互动 / 拾取 / 躲进储物柜</span></div>
          <div class="control-item"><kbd>F</kbd><span>开关手电筒</span></div>
          <div class="control-item"><kbd>G</kbd><span>投掷玻璃声响诱饵</span></div>
          <div class="control-item"><kbd>R</kbd><span>回到最近保存的检查点</span></div>
          <div class="control-item"><kbd>Esc</kbd><span>暂停游戏 / 关闭面板</span></div>
        </div>
        <button type="button" class="menu-btn primary-btn" id="btn-close-controls">关闭</button>
      </div>
    `;
    parent.appendChild(this.controlsModal);

    // 5. Credits Modal
    this.creditsModal = document.createElement('div');
    this.creditsModal.id = 'credits-modal';
    this.creditsModal.className = 'screen-overlay modal-overlay hidden';
    this.creditsModal.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title">制作组 — THE LAST SHIFT</h2>
        <p class="credits-line"><b>游戏设计、程序与关卡</b><br/>Aether-9 互动原型</p>
        <p class="credits-line"><b>3D 引擎与着色器</b><br/>Three.js WebGL PBR 渲染管线</p>
        <p class="credits-line"><b>程序化音频合成</b><br/>Web Audio API 空间音频与动态紧张度引擎</p>
        <p class="credits-line"><b>剧情与 AI 系统</b><br/>原创生存恐怖原型（"回声定位计划"）</p>
        <button type="button" class="menu-btn primary-btn" id="btn-close-credits">关闭</button>
      </div>
    `;
    parent.appendChild(this.creditsModal);

    // 6. Error Screen
    this.errorElement = document.createElement('div');
    this.errorElement.id = 'error-screen';
    this.errorElement.className = 'screen-overlay modal-overlay hidden';
    this.errorElement.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title">系统初始化错误</h2>
        <p id="error-message-text">无法初始化 3D 图形环境。</p>
      </div>
    `;
    parent.appendChild(this.errorElement);

    this.bindEvents();
  }

  private bindEvents(): void {
    this.menuElement.querySelector('#btn-new-game')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onNewGame();
    });

    this.continueBtn.addEventListener('click', () => {
      if (this.continueBtn.disabled) return;
      this.callbacks.onUiSound();
      this.callbacks.onContinueGame();
    });

    this.menuElement.querySelector('#btn-menu-settings')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onOpenSettings();
    });

    this.menuElement.querySelector('#btn-menu-controls')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.showControlsModal();
    });

    this.menuElement.querySelector('#btn-menu-credits')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.creditsModal.classList.remove('hidden');
    });

    this.resetSaveBtn.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.confirmResetBox.classList.remove('hidden');
    });

    this.menuElement.querySelector('#btn-confirm-reset-save')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onResetSave();
      this.confirmResetBox.classList.add('hidden');
    });

    this.menuElement.querySelector('#btn-cancel-reset-save')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.confirmResetBox.classList.add('hidden');
    });

    this.introElement.querySelector('#btn-begin-shift')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onCompleteIntro();
    });

    this.controlsModal.querySelector('#btn-close-controls')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.controlsModal.classList.add('hidden');
    });

    this.creditsModal.querySelector('#btn-close-credits')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.creditsModal.classList.add('hidden');
    });

    this.audioStatusBtn.addEventListener('click', () => {
      this.callbacks.onEnableAudio?.();
      this.callbacks.onUiSound();
    });
  }

  updateAudioStatus(active: boolean): void {
    const label = this.menuElement.querySelector('#audio-status-label');
    if (label) {
      label.textContent = active
        ? '恐怖主题音效播放中 // AETHER-9'
        : '点击开启恐怖主题音效';
    }
    this.audioStatusBtn.classList.toggle('audio-active', active);
  }

  updateLoadingProgress(pct: number, label: string): void {
    this.progressBarEl.style.width = `${pct}%`;
    this.progressTextEl.textContent = `${label} (${pct}%)`;
  }

  hideLoading(): void {
    this.loadingElement.classList.add('hidden');
  }

  showMenu(hasSave: boolean): void {
    this.hideLoading();
    this.introElement.classList.add('hidden');
    this.menuElement.classList.remove('hidden');
    this.continueBtn.disabled = !hasSave;
    this.resetSaveBtn.disabled = !hasSave;
    this.confirmResetBox.classList.add('hidden');
  }

  hideMenu(): void {
    this.menuElement.classList.add('hidden');
  }

  showIntro(): void {
    this.hideMenu();
    this.introElement.classList.remove('hidden');
  }

  hideIntro(): void {
    this.introElement.classList.add('hidden');
  }

  showControlsModal(): void {
    this.controlsModal.classList.remove('hidden');
  }

  showError(message: string): void {
    this.hideLoading();
    this.hideMenu();
    const textEl = this.errorElement.querySelector('#error-message-text');
    if (textEl) textEl.textContent = message;
    this.errorElement.classList.remove('hidden');
  }
}
