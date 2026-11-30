export interface GameOverCallbacks {
  onRetryCheckpoint: () => void;
  onNewGame: () => void;
  onReturnMainMenu: () => void;
  onUiSound: () => void;
}

export class GameOverScreen {
  public readonly element: HTMLElement;
  private readonly reasonEl: HTMLElement;

  constructor(parent: HTMLElement, private readonly callbacks: GameOverCallbacks) {
    this.element = document.createElement('div');
    this.element.id = 'game-over-screen';
    this.element.className = 'screen-overlay gameover-screen hidden';

    this.element.innerHTML = `
      <div class="modal-card gameover-card">
        <div class="facility-badge danger-badge">生物特征信号消失 // 02:27 AM</div>
        <h2 class="gameover-title">值班终止</h2>
        <p class="gameover-reason" id="gameover-reason">
          09 号受试体循着你的声音痕迹，一路穿行了整座设施。
        </p>
        <p class="gameover-tip">
          提示：蹲下 [Ctrl] 可以压低脚步声，趁那东西还没看见你先躲进钢制储物柜 [E]，或者扔出玻璃诱饵 [G] 把它引开。
        </p>
        <div class="menu-nav">
          <button type="button" class="menu-btn primary-btn" id="btn-gameover-retry">读取最近检查点</button>
          <button type="button" class="menu-btn" id="btn-gameover-new">重新开始值班</button>
          <button type="button" class="menu-btn" id="btn-gameover-menu">主菜单</button>
        </div>
      </div>
    `;

    parent.appendChild(this.element);
    this.reasonEl = this.element.querySelector('#gameover-reason')!;

    this.element.querySelector('#btn-gameover-retry')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onRetryCheckpoint();
    });

    this.element.querySelector('#btn-gameover-new')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onNewGame();
    });

    this.element.querySelector('#btn-gameover-menu')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onReturnMainMenu();
    });
  }

  show(reason?: string): void {
    if (reason) {
      this.reasonEl.textContent = reason;
    }
    this.element.classList.remove('hidden');
  }

  hide(): void {
    this.element.classList.add('hidden');
  }

  isVisible(): boolean {
    return !this.element.classList.contains('hidden');
  }
}
