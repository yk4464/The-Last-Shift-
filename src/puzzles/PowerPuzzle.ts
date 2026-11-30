import { GameConfig } from '../game/GameConfig';
import { EventBus } from '../utils/EventBus';

export interface PowerSwitchSpec {
  index: number;
  code: string;
  label: string;
  voltage: number;
}

export const POWER_SWITCH_SPECS: PowerSwitchSpec[] = [
  { index: 0, code: 'CIRCUIT-A1', label: '主走廊与生物实验室母线', voltage: 45 },
  { index: 1, code: 'CIRCUIT-B2', label: '低温压缩机组（故障）', voltage: 30 },
  { index: 2, code: 'CIRCUIT-C3', label: '安保电网与磁力锁继电器', voltage: 75 },
  { index: 3, code: 'CIRCUIT-D4', label: '焚化炉辅助线', voltage: 50 }
];

export class PowerPuzzle {
  private fuseInserted = false;
  private switches: boolean[] = [false, false, false, false];
  private solved = false;
  private attempts = 0;
  private lastStatusMessage = '请插入备用大电流保险丝，初始化配电母线。';

  constructor(private readonly events: EventBus) {}

  isFuseInserted(): boolean {
    return this.fuseInserted;
  }

  insertFuse(): boolean {
    if (this.fuseInserted) return true;
    this.fuseInserted = true;
    this.lastStatusMessage = '保险丝已就位。合闸前，请先把启用回路调配到精确 120V。';
    return true;
  }

  getSwitches(): boolean[] {
    return [...this.switches];
  }

  toggleSwitch(index: number): boolean {
    if (this.solved) return this.switches[index] ?? false;
    if (index < 0 || index >= this.switches.length) return false;
    this.switches[index] = !this.switches[index];
    const v = this.getCurrentVoltage();
    this.lastStatusMessage = `母线负载：${v}V / 目标 ${GameConfig.PUZZLES.POWER_TARGET_VOLTAGE}V。`;
    return this.switches[index];
  }

  setSwitches(states: boolean[]): void {
    for (let i = 0; i < this.switches.length; i++) {
      this.switches[i] = Boolean(states[i]);
    }
  }

  getCurrentVoltage(): number {
    return this.switches.reduce((sum, on, idx) => {
      return sum + (on ? POWER_SWITCH_SPECS[idx].voltage : 0);
    }, 0);
  }

  getTargetVoltage(): number {
    return GameConfig.PUZZLES.POWER_TARGET_VOLTAGE;
  }

  validateConfiguration(switches = this.switches, fuseReady = this.fuseInserted): boolean {
    if (!fuseReady) return false;
    const total = switches.reduce((sum, on, idx) => {
      return sum + (on ? POWER_SWITCH_SPECS[idx].voltage : 0);
    }, 0);
    return total === GameConfig.PUZZLES.POWER_TARGET_VOLTAGE;
  }

  attemptEngageBreaker(): { success: boolean; voltage: number; message: string } {
    this.attempts += 1;
    const voltage = this.getCurrentVoltage();

    if (!this.fuseInserted) {
      this.lastStatusMessage = '错误：B-09 保险丝槽为空。请到储藏室寻找备用保险丝。';
      return { success: false, voltage, message: this.lastStatusMessage };
    }

    if (voltage < GameConfig.PUZZLES.POWER_TARGET_VOLTAGE) {
      this.lastStatusMessage = `电压不足（${voltage}V）：不足以解开研究室磁力锁。目标为 120V（A1 45V + C3 75V）。`;
      return { success: false, voltage, message: this.lastStatusMessage };
    }

    if (voltage > GameConfig.PUZZLES.POWER_TARGET_VOLTAGE) {
      // Overload trips switches safely without softlocking
      this.switches = [false, false, false, false];
      this.lastStatusMessage = `过载（${voltage}V）：断路器安全跳闸！所有开关已重置。请精确调配 120V（A1 45V + C3 75V）。`;
      return { success: false, voltage, message: this.lastStatusMessage };
    }

    this.solved = true;
    this.lastStatusMessage = '120V 稳定：备用发电机已上线。研究室与安保继电器恢复供电。';
    this.events.emit('puzzle:solved', { type: 'power', id: 'electrical_routing' });
    this.events.emit('power:restored', { level: 'partial' });
    return { success: true, voltage, message: this.lastStatusMessage };
  }

  isSolved(): boolean {
    return this.solved;
  }

  getLastStatusMessage(): string {
    return this.lastStatusMessage;
  }

  getAttempts(): number {
    return this.attempts;
  }

  restoreState(fuseInserted: boolean, switches: boolean[], solved: boolean): void {
    this.fuseInserted = fuseInserted;
    this.setSwitches(switches);
    this.solved = solved;
    if (solved) {
      this.lastStatusMessage = '120V 稳定：备用发电机已上线。';
    }
  }

  reset(): void {
    this.fuseInserted = false;
    this.switches = [false, false, false, false];
    this.solved = false;
    this.attempts = 0;
    this.lastStatusMessage = '请插入备用大电流保险丝，初始化配电母线。';
  }
}
