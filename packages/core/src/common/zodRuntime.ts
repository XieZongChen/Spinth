import { z } from 'zod';

/**
 * zod 运行时配置（生产 CSP 兼容）：zod v4 默认探测 JIT（new Function），
 * 即使异常被捕获，严格 CSP 仍会上报 securitypolicyviolation——上游已知，
 * util.js 明示 `jitless` 跳过探测。解析改走解释器路径，本仓库 schema 量级
 * 下的性能差异不可测。pwa.spec P4 以 0 violation 锁死该回归
 * （docs/05-ui-and-platform/pwa-and-offline.md）。
 */
// 依赖下限：探测跳过（jitless 分支）需 zod ≥4.6（package.json 已对齐 ^4.6.7）——
// 降级安装会让这份配置静默失效，P4 的 0 violation 断言即红。
z.config({ jitless: true });
