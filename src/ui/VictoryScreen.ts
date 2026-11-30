import { StoryDocument } from '../story/Documents';

export interface VictorySummaryData {
  elapsedSeconds: number;
  discoveredDocs: StoryDocument[];
  totalDocs: number;
  accessedTerminalsCount: number;
  totalTerminals: number;
  deathCount: number;
}

export interface VictoryCallbacks {
  onPlayAgain: () => void;
  onReturnMainMenu: () => void;
  onUiSound: () => void;
}

export class VictoryScreen {
  public readonly element: HTMLElement;

  constructor(parent: HTMLElement, private readonly callbacks: VictoryCallbacks) {
    this.element = document.createElement('div');
    this.element.id = 'victory-screen';
    this.element.className = 'screen-overlay victory-screen hidden';

    this.element.innerHTML = `
      <div class="modal-card victory-card">
        <div class="facility-badge success-badge">隔离气闸已突破 // 02:44 AM</div>
        <h2 class="victory-title">你熬过了最后一班</h2>
        <p class="victory-epilogue" id="victory-epilogue">
          沉重的气动防爆门在你身后轰然合拢，排空警报在松林山谷间回荡。
          冰冷的山风灌进肺里。B-09 区里，09 号受试体朝强化钢板砸了一拳——被永远封在了里面。
        </p>

        <div class="victory-stats-grid">
          <div class="stat-box">
            <span class="stat-label">值班时长</span>
            <strong class="stat-val" id="victory-time">00:00</strong>
          </div>
          <div class="stat-box">
            <span class="stat-label">找回文档</span>
            <strong class="stat-val" id="victory-docs-count">0 / 7</strong>
          </div>
          <div class="stat-box">
            <span class="stat-label">解密终端</span>
            <strong class="stat-val" id="victory-terminals-count">0 / 2</strong>
          </div>
          <div class="stat-box">
            <span class="stat-label">调查评级</span>
            <strong class="stat-val" id="victory-truth-status">幸存者</strong>
          </div>
        </div>

        <div class="victory-discoveries-section">
          <div class="hud-section-tag">已收集证据档案</div>
          <ul class="victory-discovered-list" id="victory-discovered-list"></ul>
        </div>

        <div class="modal-actions">
          <button type="button" class="menu-btn primary-btn" id="btn-victory-play-again">开始新一班</button>
          <button type="button" class="menu-btn" id="btn-victory-menu">返回主菜单</button>
        </div>
      </div>
    `;

    parent.appendChild(this.element);

    this.element.querySelector('#btn-victory-play-again')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onPlayAgain();
    });

    this.element.querySelector('#btn-victory-menu')!.addEventListener('click', () => {
      this.callbacks.onUiSound();
      this.callbacks.onReturnMainMenu();
    });
  }

  show(summary: VictorySummaryData): void {
    const mins = Math.floor(summary.elapsedSeconds / 60);
    const secs = Math.floor(summary.elapsedSeconds % 60);
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    this.element.querySelector('#victory-time')!.textContent = timeStr;
    this.element.querySelector('#victory-docs-count')!.textContent =
      `${summary.discoveredDocs.length} / ${summary.totalDocs}`;
    this.element.querySelector('#victory-terminals-count')!.textContent =
      `${summary.accessedTerminalsCount} / ${summary.totalTerminals}`;

    const fullTruth =
      summary.discoveredDocs.length >= 5 && summary.accessedTerminalsCount >= 2;
    this.element.querySelector('#victory-truth-status')!.textContent = fullTruth
      ? '吹哨人（知晓全部真相）'
      : '幸存者（成功逃离）';

    const listEl = this.element.querySelector('#victory-discovered-list')!;
    if (summary.discoveredDocs.length === 0) {
      listEl.innerHTML = '<li>你没带走任何一份文档，就这么逃了出来。</li>';
    } else {
      listEl.innerHTML = summary.discoveredDocs
        .map((d) => `<li><b>${d.title}</b> — <span>${d.location}</span></li>`)
        .join('');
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
