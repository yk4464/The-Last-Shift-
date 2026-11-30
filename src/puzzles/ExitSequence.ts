import { GameConfig } from '../game/GameConfig';
import { EventBus } from '../utils/EventBus';

export interface ExitRequirementCheck {
  powerRestored: boolean;
  hasLevel2Card: boolean;
  hasMasterOverrideCard: boolean;
}

export class ExitSequence {
  private credentialsInserted = false;
  private overrideCodeVerified = false;
  private codeBuffer = '';
  private statusMessage = '隔离封锁生效中——需要凭证';

  constructor(private readonly events: EventBus) {}

  getMissingRequirements(state: ExitRequirementCheck): string[] {
    const missing: string[] = [];
    if (!state.powerRestored) {
      missing.push('在配电室恢复备用发电机电力');
    }
    if (!state.hasLevel2Card) {
      missing.push('取回二级研究门禁卡（研究室）');
    }
    if (!state.hasMasterOverrideCard) {
      missing.push('取回主控门禁卡（安保室）');
    }
    return missing;
  }

  canInsertCredentials(state: ExitRequirementCheck): boolean {
    return this.getMissingRequirements(state).length === 0;
  }

  insertCredentials(state: ExitRequirementCheck): { success: boolean; message: string } {
    const missing = this.getMissingRequirements(state);
    if (missing.length > 0) {
      this.statusMessage = `缺少前置条件：${missing.join(' | ')}`;
      return { success: false, message: this.statusMessage };
    }
    this.credentialsInserted = true;
    this.statusMessage = '双卡已接受——请输入封锁净化密码（7904）';
    return { success: true, message: this.statusMessage };
  }

  pressDigit(digit: string): string {
    if (this.overrideCodeVerified) return this.codeBuffer;
    if (!/^[0-9]$/.test(digit)) return this.codeBuffer;
    if (this.codeBuffer.length < 4) {
      this.codeBuffer += digit;
    }
    return this.codeBuffer;
  }

  clearCode(): void {
    if (this.overrideCodeVerified) return;
    this.codeBuffer = '';
  }

  getCodeBuffer(): string {
    return this.codeBuffer;
  }

  attemptActivateExit(
    state: ExitRequirementCheck,
    codeInput = this.codeBuffer
  ): { success: boolean; message: string } {
    const missing = this.getMissingRequirements(state);
    if (missing.length > 0) {
      this.statusMessage = `封锁状态——仍缺少：${missing.join('、')}`;
      return { success: false, message: this.statusMessage };
    }

    this.credentialsInserted = true;

    if (codeInput.trim() !== GameConfig.PUZZLES.FINAL_EXIT_CODE) {
      this.codeBuffer = '';
      this.statusMessage = '净化密码错误——请查阅安保终端第 2 条记录（密码：7904）';
      return { success: false, message: this.statusMessage };
    }

    this.overrideCodeVerified = true;
    this.codeBuffer = GameConfig.PUZZLES.FINAL_EXIT_CODE;
    this.statusMessage = '隔离封印已解除——气闸撤离准备就绪';
    this.events.emit('puzzle:solved', { type: 'exit', id: 'final_exit' });
    return { success: true, message: this.statusMessage };
  }

  isCredentialsInserted(): boolean {
    return this.credentialsInserted;
  }

  isExitReady(): boolean {
    return this.credentialsInserted && this.overrideCodeVerified;
  }

  getStatusMessage(): string {
    return this.statusMessage;
  }

  restoreState(credentialsInserted: boolean, overrideCodeVerified: boolean): void {
    this.credentialsInserted = credentialsInserted;
    this.overrideCodeVerified = overrideCodeVerified;
    if (overrideCodeVerified) {
      this.codeBuffer = GameConfig.PUZZLES.FINAL_EXIT_CODE;
      this.statusMessage = '隔离封印已解除——气闸撤离准备就绪';
    }
  }

  reset(): void {
    this.credentialsInserted = false;
    this.overrideCodeVerified = false;
    this.codeBuffer = '';
    this.statusMessage = '隔离封锁生效中——需要凭证';
  }
}
