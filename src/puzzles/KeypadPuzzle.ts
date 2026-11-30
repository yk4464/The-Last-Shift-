import { GameConfig } from '../game/GameConfig';
import { EventBus } from '../utils/EventBus';

export class KeypadPuzzle {
  private buffer = '';
  private unlocked = false;
  private errorCount = 0;
  private statusMessage = '请输入 4 位安保密码';

  constructor(
    private readonly events: EventBus,
    private readonly targetCode: string = GameConfig.PUZZLES.SECURITY_KEYPAD_CODE,
    private readonly puzzleId = 'security_keypad'
  ) {}

  pressDigit(digit: string): string {
    if (this.unlocked) return this.buffer;
    if (!/^[0-9]$/.test(digit)) return this.buffer;
    if (this.buffer.length < 4) {
      this.buffer += digit;
      this.statusMessage = `输入：${this.buffer.padEnd(4, '•')}`;
    }
    return this.buffer;
  }

  backspace(): string {
    if (this.unlocked) return this.buffer;
    this.buffer = this.buffer.slice(0, -1);
    this.statusMessage = this.buffer.length > 0 ? `输入：${this.buffer}` : '请输入 4 位安保密码';
    return this.buffer;
  }

  clear(): void {
    if (this.unlocked) return;
    this.buffer = '';
    this.statusMessage = '已清空输入';
  }

  getBuffer(): string {
    return this.buffer;
  }

  validateCode(code: string): boolean {
    return code.trim() === this.targetCode;
  }

  submit(codeOverride?: string): { success: boolean; message: string } {
    const candidate = codeOverride !== undefined ? codeOverride : this.buffer;
    if (this.validateCode(candidate)) {
      this.unlocked = true;
      this.buffer = this.targetCode;
      this.statusMessage = '密码正确——安保室磁力锁已解除';
      this.events.emit('puzzle:solved', { type: 'keypad', id: this.puzzleId });
      return { success: true, message: this.statusMessage };
    }

    this.errorCount += 1;
    this.buffer = '';
    this.statusMessage = '密码错误——请查阅研究室中 Vance 博士的备忘';
    return { success: false, message: this.statusMessage };
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  getErrorCount(): number {
    return this.errorCount;
  }

  getStatusMessage(): string {
    return this.statusMessage;
  }

  restoreState(unlocked: boolean): void {
    this.unlocked = unlocked;
    if (unlocked) {
      this.buffer = this.targetCode;
      this.statusMessage = '密码正确——安保室磁力锁已解除';
    }
  }

  reset(): void {
    this.buffer = '';
    this.unlocked = false;
    this.errorCount = 0;
    this.statusMessage = '请输入 4 位安保密码';
  }
}
