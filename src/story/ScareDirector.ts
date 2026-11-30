import * as THREE from 'three';
import { EventBus } from '../utils/EventBus';

export interface ScriptedScareZone {
  id: string;
  position: THREE.Vector3;
  radius: number;
  type: 'light_flicker' | 'vent_impact' | 'distant_silhouette' | 'radio_whisper' | 'containment_breach';
  subtitle: string;
  requiresPowerRestored?: boolean;
}

export const SCRIPTED_SCARE_ZONES: ScriptedScareZone[] = [
  {
    id: 'scare_corridor_first_entry',
    position: new THREE.Vector3(0, 0, -10),
    radius: 3.4,
    type: 'light_flicker',
    subtitle: '[广播杂音]："……变电站 B 已离线……生物医学收容完整度 14%……"'
  },
  {
    id: 'scare_exam_room_tray',
    position: new THREE.Vector3(-12, 0, -10),
    radius: 3.8,
    type: 'vent_impact',
    subtitle: '[头顶金属闷响]：诊疗室天花板的风管里，有沉重的东西挪动了一下。'
  },
  {
    id: 'scare_basement_pipe_burst',
    position: new THREE.Vector3(12, 0, -20),
    radius: 3.6,
    type: 'distant_silhouette',
    subtitle: '[远处的刮擦声]：爪子在前方的钢管上刮过，随即没入黑暗。'
  },
  {
    id: 'scare_lab_pod_shatter',
    position: new THREE.Vector3(-13, 0, -22),
    radius: 4.0,
    type: 'containment_breach',
    requiresPowerRestored: true,
    subtitle: '[声学尖峰]：09 号收容舱剧烈共振——你的手电光束开始发颤。'
  },
  {
    id: 'scare_security_radio',
    position: new THREE.Vector3(-10, 0, -33),
    radius: 3.5,
    type: 'radio_whisper',
    requiresPowerRestored: true,
    subtitle: '[Mercer 电台录音]："别在北厅的走廊里奔跑，它会听见……躲进储物柜……"'
  }
];

export class ScareDirector {
  private triggeredIds: Set<string> = new Set();

  constructor(private readonly events: EventBus) {}

  update(playerPosition: THREE.Vector3, powerRestored: boolean): void {
    for (const zone of SCRIPTED_SCARE_ZONES) {
      if (this.triggeredIds.has(zone.id)) continue;
      if (zone.requiresPowerRestored && !powerRestored) continue;

      const dist = playerPosition.distanceTo(zone.position);
      if (dist <= zone.radius) {
        this.triggerEvent(zone.id, zone.type, zone.subtitle);
      }
    }
  }

  triggerEvent(id: string, type: string, subtitle?: string): boolean {
    if (this.triggeredIds.has(id)) return false;
    this.triggeredIds.add(id);

    this.events.emit('scare:triggered', {
      id,
      type,
      subtitle,
      duration: 2.2
    });

    if (subtitle) {
      this.events.emit('subtitle:show', {
        text: subtitle,
        duration: 5.5
      });
    }
    return true;
  }

  hasTriggered(id: string): boolean {
    return this.triggeredIds.has(id);
  }

  getTriggeredIds(): string[] {
    return Array.from(this.triggeredIds);
  }

  restoreState(ids: string[]): void {
    this.triggeredIds = new Set(ids);
  }

  reset(): void {
    this.triggeredIds.clear();
  }
}
