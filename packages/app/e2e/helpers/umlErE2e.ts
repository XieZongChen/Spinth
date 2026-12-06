import { type Page } from '@playwright/test';

/** UML / ER 双样本固定数据（docs/04-widgets-and-diagrams/uml-class-and-er.md）：engine.add 直建，坐标为世界坐标，
 *  视觉基线与项目文件往返复用；U-6 的真实手势另测。 */

export const UML_CLASS_SAMPLE_CLIP = { x: 60, y: 114, width: 920, height: 560 } as const;
export const ER_SAMPLE_CLIP = { x: 60, y: 144, width: 820, height: 420 } as const;

export const UML_CLASS_IDS = {
  frame: 'uml-frame-auth',
  user: 'uml-user',
  service: 'uml-auth-service',
  token: 'uml-token-store',
  audit: 'uml-audit-log',
  compose: 'uml-rel-compose',
  implement: 'uml-rel-implement',
  aggregate: 'uml-rel-aggregate',
  depend: 'uml-rel-depend',
} as const;

export const ER_SAMPLE_IDS = {
  users: 'er-users',
  orders: 'er-orders',
  products: 'er-products',
  oneN: 'er-rel-one-n',
  manyM: 'er-rel-n-m',
} as const;

type Widget = Record<string, unknown>;

async function engineAdd(page: Page, widgets: Widget[]): Promise<void> {
  await page.evaluate((ws) => {
    const eng = (
      window as unknown as {
        __spinthDebug: {
          __debug: { engine: { add(w: unknown): void; genInitialOrder(): string } };
        };
      }
    ).__spinthDebug.__debug.engine;
    for (const w of ws) eng.add({ zOrder: eng.genInitialOrder(), ...w });
  }, widgets);
  await page.waitForTimeout(350);
}

const line = (
  id: string,
  startNodeId: string,
  endNodeId: string,
  startJoin: string,
  endJoin: string,
  points: Array<[number, number]>,
  style: Record<string, unknown>,
): Widget => ({
  id,
  type: 'LINE',
  startNodeId,
  endNodeId,
  startJoin,
  endJoin,
  lineType: 'ELBOWED',
  color: '#4b5563',
  strokeWidth: 2,
  startArrow: 'none',
  endArrow: 'arrow',
  dashed: false,
  points,
  ...style,
});

/** 类图样本：auth 包内 User / AuthService / «interface» TokenStore，包外 AuditLog；
 *  组合 / 实现 / 聚合 / 依赖四条关系 + 多重性。 */
export async function buildUmlClassSample(page: Page): Promise<void> {
  const ids = UML_CLASS_IDS;
  await engineAdd(page, [
    {
      id: ids.frame,
      type: 'FRAME',
      title: 'auth',
      color: '#ffffff',
      fill: 'none',
      borderColor: '#64748b',
      borderStyle: 'solid',
      x: 80,
      y: 110,
      width: 520,
      height: 440,
    },
    {
      id: ids.user,
      type: 'COMPARTMENT',
      variant: 'class',
      header: 'User',
      sections: ['- id: uuid\n- name: string', '+ login(): void\n+ logout(): void'],
      color: '#ffffff',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      parentId: ids.frame,
      x: 120,
      y: 170,
      width: 200,
      height: 160,
    },
    {
      id: ids.service,
      type: 'COMPARTMENT',
      variant: 'class',
      header: 'AuthService',
      sections: ['- users: Map', '+ login(): Token\n+ logout(): void'],
      color: '#ffffff',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      parentId: ids.frame,
      x: 360,
      y: 170,
      width: 200,
      height: 160,
    },
    {
      id: ids.token,
      type: 'COMPARTMENT',
      variant: 'class',
      stereotype: 'interface',
      header: 'TokenStore',
      sections: ['+ find(token: string)\n+ save(token: Token)'],
      color: '#ffffff',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      parentId: ids.frame,
      x: 120,
      y: 350,
      width: 200,
      height: 132,
    },
    {
      id: ids.audit,
      type: 'COMPARTMENT',
      variant: 'class',
      header: 'AuditLog',
      sections: ['- entries: Log[]', '+ record(event: Event)'],
      color: '#ffffff',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      x: 680,
      y: 170,
      width: 200,
      height: 160,
    },
    line(
      ids.compose,
      ids.service,
      ids.user,
      'left',
      'right',
      [
        [360, 250],
        [320, 250],
      ],
      {
        startArrow: 'diamond',
        endArrow: 'none',
        startLabel: '1',
        endLabel: '1..*',
      },
    ),
    line(
      ids.implement,
      ids.service,
      ids.token,
      'left',
      'right',
      [
        [360, 290],
        [340, 290],
        [340, 400],
        [320, 400],
      ],
      {
        endArrow: 'hollow-triangle',
        dashed: true,
      },
    ),
    line(
      ids.aggregate,
      ids.user,
      ids.audit,
      'top',
      'top',
      [
        [220, 170],
        [220, 90],
        [780, 90],
        [780, 170],
      ],
      {
        startArrow: 'hollow-diamond',
        endArrow: 'none',
        startLabel: '0..1',
        endLabel: '*',
      },
    ),
    {
      // 依赖画成自由线：避免直建后被 LineService 的锚定重路由改道穿框；
      // 箭头/虚线/标签语义不变
      ...line(
        ids.depend,
        ids.audit,
        ids.user,
        'bottom',
        'left',
        [
          [780, 330],
          [780, 590],
          [70, 590],
          [70, 250],
          [120, 250],
        ],
        {
          endArrow: 'arrow',
          dashed: true,
        },
      ),
      startNodeId: null,
      endNodeId: null,
    },
  ]);
  // LineService 的初始化重路由会覆盖直建的 points；样本固定回放路由，保证视觉可重复
  await page.evaluate(
    (pts) => {
      const eng = (
        window as unknown as {
          __spinthDebug: {
            __debug: {
              engine: { getModelById(id: string): { update(q: unknown): void } | undefined };
            };
          };
        }
      ).__spinthDebug.__debug.engine;
      for (const [id, points] of pts) eng.getModelById(id)?.update({ points });
    },
    [
      [
        ids.compose,
        [
          [360, 250],
          [320, 250],
        ],
      ],
      [
        ids.implement,
        [
          [360, 290],
          [340, 290],
          [340, 400],
          [320, 400],
        ],
      ],
      [
        ids.aggregate,
        [
          [220, 170],
          [220, 90],
          [780, 90],
          [780, 170],
        ],
      ],
      [
        ids.depend,
        [
          [780, 330],
          [780, 590],
          [70, 590],
          [70, 250],
          [120, 250],
        ],
      ],
    ] as Array<[string, Array<[number, number]>]>,
  );
  await page.waitForTimeout(150);
}

/** ER 样本：users / orders / products + 1:N 与 N:M 两端标签。 */
export async function buildErSample(page: Page): Promise<void> {
  const ids = ER_SAMPLE_IDS;
  await engineAdd(page, [
    {
      id: ids.users,
      type: 'COMPARTMENT',
      variant: 'entity',
      header: 'users',
      sections: ['PK id uuid\nemail varchar'],
      color: '#ffffff',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      x: 100,
      y: 150,
      width: 220,
      height: 132,
    },
    {
      id: ids.orders,
      type: 'COMPARTMENT',
      variant: 'entity',
      header: 'orders',
      sections: ['PK id uuid\nFK user_id uuid\ntotal decimal'],
      color: '#ffffff',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      x: 500,
      y: 150,
      width: 220,
      height: 160,
    },
    {
      id: ids.products,
      type: 'COMPARTMENT',
      variant: 'entity',
      header: 'products',
      sections: ['PK id uuid\nname varchar'],
      color: '#ffffff',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      x: 500,
      y: 360,
      width: 220,
      height: 132,
    },
    line(
      ids.oneN,
      ids.users,
      ids.orders,
      'right',
      'left',
      [
        [320, 216],
        [500, 216],
      ],
      {
        startArrow: 'er-one',
        endArrow: 'er-many',
        startLabel: '1',
        endLabel: 'N',
      },
    ),
    line(
      ids.manyM,
      ids.orders,
      ids.products,
      'bottom',
      'top',
      [
        [610, 310],
        [610, 360],
      ],
      {
        startArrow: 'er-many',
        endArrow: 'er-zero-many',
        startLabel: '1..*',
        endLabel: '0..*',
      },
    ),
  ]);
}
