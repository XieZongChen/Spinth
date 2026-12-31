// @ts-check
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

/** packages/core 的 UI 框架禁令（内部分层规则块共用，避免 flat config 覆盖时丢失） */
const CORE_UI_FRAMEWORK_IMPORT = {
  group: ['react', 'react-dom', 'react-*', 'zustand', 'jotai'],
  message:
    '@spinth/core 是框架无关 SDK，禁止依赖任何 UI 框架/状态库（见 docs/01-architecture/conventions.md）',
};

/** packages/app 的引擎/数据引擎禁令（多个规则块共用，避免 flat config 覆盖时字面复制） */
const APP_ENGINE_IMPORT = {
  group: ['pixi.js', 'pixi-*', 'yjs', 'y-*'],
  message:
    '@spinth/app 是 UI 与应用壳层，禁止直接操作渲染引擎与数据引擎（见 docs/05-ui-and-platform/ui-layer.md）',
};

/** 图标库直引禁令：语义名注册表是唯一入口 */
const LUCIDE_IMPORT = {
  group: ['lucide-react'],
  message:
    '图标统一经 components/Icon.tsx 的语义名注册表引入，禁止直接 import 图标库（见 docs/05-ui-and-platform/ui-layer.md §4）',
};

/** 横向层禁止直接按控件类型字面量分支（配套 scripts/check-arch-ratchets.mjs） */
const HORIZONTAL_TYPE_LITERAL_SYNTAX = {
  selector:
    ':not(TSLiteralType) > Literal[value=/^(SHAPE|TEXT|STICKY|LINE|PEN|IMAGE|SYMBOL|FRAME|LIFELINE|ACTIVATION|COMPARTMENT|MIND_MAP|ORG_CHART)$/]',
  message:
    '横向层不认具体控件类型：改用 WIDGET_REGISTRY 静态能力或横向 Trait（docs/04-widgets-and-diagrams/widget-system.md）',
};

/** 组合根禁止构造后补线赋值（配套 scripts/check-arch-ratchets.mjs） */
const POST_CONSTRUCT_HOOK_SYNTAX = {
  selector:
    "AssignmentExpression[operator='='][left.type='MemberExpression'][left.computed=false][left.property.name=/^(on[A-Z]\\w*|\\w*(Probe|Delegate|Hook|Guard))$/]",
  message:
    '组合根禁止构造后补线赋值：改用构造注入 deps 或只读 rxjs 流（docs/01-architecture/conventions.md）',
};

/**
 * spinth ESLint flat config
 *
 * 包边界铁律（详见 AGENTS.md 与 docs/01-architecture/conventions.md）：
 *  - packages/core  框架无关 SDK：禁止 import 任何 UI 框架 / 状态库，内部五层严格单向
 *  - packages/app   UI 与应用壳：禁止直接操作 PIXI / Yjs；仅 store / a11y / components 可消费 @spinth/core 公开 API，
 *                   壳层功能域（boards / project / storage / notices / App）只消费内部 UI 层与 @spinth/core/host
 */
export default tseslint.config(
  // .cache/**：本地工具工作区（如 visual-linux 执行器的源码副本），不是仓库代码
  { ignores: ['**/dist/**', '**/node_modules/**', '**/public/__spinth-recorder.js', '.cache/**'] },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // 钩子参数约定：下划线前缀 = 有意忽略
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  // ---- packages/core：框架无关 SDK 与内部分层 ----
  // 依赖方向严格单向：types / common ← base ← traits ← platform ← widgets ← tools ← board（+ mermaid）
  {
    files: ['packages/core/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [CORE_UI_FRAMEWORK_IMPORT] }],
    },
  },
  {
    files: ['packages/core/src/types/*.ts', 'packages/core/src/common/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CORE_UI_FRAMEWORK_IMPORT,
            {
              group: [
                '../base',
                '../base/**',
                '../traits',
                '../traits/**',
                '../platform',
                '../platform/**',
                '../widgets',
                '../widgets/**',
                '../tools',
                '../tools/**',
                '../board',
                '../board/**',
                '../mermaid',
                '../mermaid/**',
              ],
              message:
                'core 分层约束：types / common 是最底层，禁止依赖 base / traits / platform / widgets / tools / board（见 docs/01-architecture/conventions.md）',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/core/src/types/*/**/*.ts', 'packages/core/src/common/*/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CORE_UI_FRAMEWORK_IMPORT,
            {
              group: [
                '../../base',
                '../../base/**',
                '../../traits',
                '../../traits/**',
                '../../platform',
                '../../platform/**',
                '../../widgets',
                '../../widgets/**',
                '../../tools',
                '../../tools/**',
                '../../board',
                '../../board/**',
                '../../mermaid',
                '../../mermaid/**',
                '../../../base',
                '../../../base/**',
                '../../../traits',
                '../../../traits/**',
                '../../../platform',
                '../../../platform/**',
                '../../../widgets',
                '../../../widgets/**',
                '../../../tools',
                '../../../tools/**',
                '../../../board',
                '../../../board/**',
                '../../../mermaid',
                '../../../mermaid/**',
              ],
              message:
                'core 分层约束：types / common 是最底层，禁止依赖 base / traits / platform / widgets / tools / board（见 docs/01-architecture/conventions.md）',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/core/src/base/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CORE_UI_FRAMEWORK_IMPORT,
            {
              group: [
                '**/traits',
                '**/traits/**',
                '**/platform',
                '**/platform/**',
                '**/widgets',
                '**/widgets/**',
                '**/tools',
                '**/tools/**',
                '**/board',
                '**/board/**',
                '**/mermaid',
                '**/mermaid/**',
              ],
              message:
                'core 分层约束：base 禁止依赖 traits / platform / widgets / tools / board（见 docs/01-architecture/conventions.md）',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/core/src/traits/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CORE_UI_FRAMEWORK_IMPORT,
            {
              group: [
                '**/platform',
                '**/platform/**',
                '**/widgets',
                '**/widgets/**',
                '**/tools',
                '**/tools/**',
                '**/board',
                '**/board/**',
                '**/mermaid',
                '**/mermaid/**',
              ],
              message:
                'core 分层约束：traits 仅可依赖 types / common / base，禁止依赖 platform / widgets / tools / board（见 docs/01-architecture/conventions.md）',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/core/src/platform/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CORE_UI_FRAMEWORK_IMPORT,
            {
              group: [
                '**/widgets',
                '**/widgets/**',
                '**/tools',
                '**/tools/**',
                '**/board',
                '**/board/**',
                '**/mermaid',
                '**/mermaid/**',
              ],
              message:
                'core 分层约束：platform 禁止依赖 widgets / tools / board（见 docs/01-architecture/conventions.md）',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/core/src/widgets/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CORE_UI_FRAMEWORK_IMPORT,
            {
              group: [
                '**/tools',
                '**/tools/**',
                '**/board',
                '**/board/**',
                '**/mermaid',
                '**/mermaid/**',
              ],
              message:
                'core 分层约束：widgets 禁止依赖 tools / board / 组合根（见 docs/01-architecture/conventions.md）',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/core/src/tools/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CORE_UI_FRAMEWORK_IMPORT,
            {
              group: ['**/board', '**/board/**', '**/mermaid', '**/mermaid/**'],
              message:
                'core 分层约束：tools 禁止依赖 board / 组合根与 mermaid（见 docs/01-architecture/conventions.md）',
            },
          ],
        },
      ],
    },
  },

  // ---- 文件规模预警：非测试源码 500 行 ----
  {
    files: ['packages/*/src/**/*.{ts,tsx}'],
    ignores: ['**/__tests__/**', '**/*.test.*', '**/*.spec.*', '**/e2e/**'],
    rules: {
      'max-lines': ['warn', { max: 500, skipBlankLines: false, skipComments: false }],
    },
  },

  // ---- 架构护栏预警（与 scripts/check-arch-ratchets.mjs 范围和白名单严格一致） ----
  {
    files: [
      'packages/core/src/traits/**/*.ts',
      'packages/core/src/platform/**/*.ts',
      'packages/core/src/board/**/*.ts',
    ],
    ignores: [
      '**/__tests__/**',
      '**/*.test.*',
      '**/*.spec.*',
      'packages/core/src/board/templates/**',
      'packages/core/src/board/dev/**',
      'packages/core/src/board/api/boardMermaid.ts',
      'packages/core/src/board/assembly/widgetRuntime.ts',
    ],
    rules: {
      'no-restricted-syntax': ['warn', HORIZONTAL_TYPE_LITERAL_SYNTAX],
    },
  },
  {
    files: ['packages/core/src/board/assembly/**/*.ts'],
    ignores: [
      '**/__tests__/**',
      '**/*.test.*',
      '**/*.spec.*',
      'packages/core/src/board/assembly/widgetRuntime.ts',
    ],
    rules: {
      'no-restricted-syntax': ['warn', HORIZONTAL_TYPE_LITERAL_SYNTAX, POST_CONSTRUCT_HOOK_SYNTAX],
    },
  },
  {
    files: ['packages/core/src/board/assembly/widgetRuntime.ts'],
    rules: {
      'no-restricted-syntax': ['warn', POST_CONSTRUCT_HOOK_SYNTAX],
    },
  },

  // ---- packages/app：UI 胶水层与应用壳 ----
  {
    files: ['packages/app/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-restricted-imports': ['error', { patterns: [APP_ENGINE_IMPORT] }],
    },
  },

  // 图标库直引限制单独成块：唯一的例外是 lucide 直映表
  // （components/icons/lucideIcons.tsx）。flat config 中后定义的同名规则覆盖
  // 前定义，所以本块必须同时带上引擎禁令（共享常量）。
  {
    files: ['packages/app/**/*.{ts,tsx}'],
    ignores: ['packages/app/src/components/icons/lucideIcons.tsx'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [APP_ENGINE_IMPORT, LUCIDE_IMPORT] }],
    },
  },

  // 应用壳业务域（boards / project / storage / notices / 壳入口）：
  // 禁止直引 @spinth/core 主入口与 /dev，仅允许通过内部 store/components 或 @spinth/core/host 消费
  {
    files: [
      'packages/app/src/App.tsx',
      'packages/app/src/main.tsx',
      'packages/app/src/tabSession.ts',
      'packages/app/src/boards/**/*.{ts,tsx}',
      'packages/app/src/project/**/*.{ts,tsx}',
      'packages/app/src/storage/**/*.{ts,tsx}',
      'packages/app/src/notices/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@spinth/core',
              message:
                '应用壳业务域禁止直引 @spinth/core 主入口，请经 store/components 或非 UI 子路径 @spinth/core/host 消费（见 docs/01-architecture/conventions.md）',
            },
          ],
          patterns: [
            APP_ENGINE_IMPORT,
            LUCIDE_IMPORT,
            {
              group: ['@spinth/core/*', '!@spinth/core/host'],
              message:
                '应用壳业务域仅允许消费非 UI 子路径 @spinth/core/host，禁止越层触碰 SDK 内部子路径（见 docs/01-architecture/conventions.md）',
            },
          ],
        },
      ],
    },
  },
);
