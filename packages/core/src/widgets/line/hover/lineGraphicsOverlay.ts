import { Container, Graphics } from 'pixi.js';
import { markRender } from '../../../common/render';

/** line 浮层公共壳：Graphics + optionLayer 挂载 + 显隐标脏 + 销毁链 */
export abstract class LineGraphicsOverlay extends Container {
  protected readonly g = new Graphics();

  constructor(parent: Container) {
    super();
    this.eventMode = 'none';
    this.visible = false;
    this.addChild(this.g);
    parent.addChild(this);
  }

  protected reveal(): void {
    this.visible = true;
    markRender();
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    markRender();
  }

  override destroy(): void {
    this.g.destroy();
    super.destroy({ children: true });
  }
}
