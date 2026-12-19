import { Container, Graphics, Text } from 'pixi.js';
import { hexToNum, safeHex6 } from '../../common/color';
import { contrastTextOn } from '../../common/contrast';
import { resolveThemeBorder, resolveThemeFill } from '../../common/darkSurface';
import { CANVAS_FONT_SANS } from '../../common/font';
import { currentTextTheme, defaultTextColor } from '../../platform/textEngine/theme';
import type { CompartmentData } from '../../types';
import {
  CLASS_TEXT_SIZE,
  COMPARTMENT_BORDER,
  COMPARTMENT_HEADER_BG_DARK,
  COMPARTMENT_HEADER_BG_LIGHT,
  COMPARTMENT_PAD_X,
  HEADER_TEXT_SIZE,
  SECTION_LINE_H,
  SECTION_PAD_Y,
  STEREOTYPE_TEXT_SIZE,
  parseEntityRow,
  sectionClipRect,
  type ICompartmentLayout,
} from './compartmentLayout';

/** COMPARTMENT 的配色/绘制：样式解析（缺省派生、深浅底对比度）单源，
 *  VM 只负责生命周期与编辑态开关。 */

/** 深色模式默认暗面与默认边框（与 app tokens --spinth-surface / border 同源） */
const COMPARTMENT_DARK_FILL = '#26262f';
const COMPARTMENT_DARK_BORDER = '#45454f';

export type CompartmentEditingPart = 'header' | number | null;

export interface ICompartmentColors {
  fill: string;
  border: string;
  headerBg: string;
  headerText: string;
  bodyText: string;
  muted: string;
  badgePkBg: string;
  badgePkText: string;
  badgeFkBg: string;
  badgeFkText: string;
}

export function resolveCompartmentColors(data: CompartmentData): ICompartmentColors {
  const dark = currentTextTheme() === 'dark';
  const resolvedFill = safeHex6(data.color, '#ffffff');
  const fill =
    dark && resolvedFill.toLowerCase() === '#ffffff'
      ? COMPARTMENT_DARK_FILL
      : resolveThemeFill(resolvedFill);
  const resolvedBorder = safeHex6(data.borderColor, COMPARTMENT_BORDER);
  const border =
    dark && resolvedBorder.toLowerCase() === COMPARTMENT_BORDER
      ? COMPARTMENT_DARK_BORDER
      : resolveThemeBorder(resolvedBorder);
  const rawHeaderBg = safeHex6(
    data.headerBg,
    data.variant === 'entity'
      ? dark
        ? COMPARTMENT_HEADER_BG_DARK
        : COMPARTMENT_HEADER_BG_LIGHT
      : fill,
  );
  const headerBg = data.headerBg ? resolveThemeFill(rawHeaderBg) : rawHeaderBg;
  const bodyText = contrastTextOn(fill);
  return {
    fill,
    border,
    headerBg,
    headerText: contrastTextOn(headerBg),
    bodyText,
    muted: bodyText === '#ffffff' ? '#cbd5e1' : '#6b7280',
    badgePkBg: '#fef3c7',
    badgePkText: '#92400e',
    badgeFkBg: '#e2e8f0',
    badgeFkText: '#334155',
  };
}

export function drawCompartmentFrame(
  g: Graphics,
  data: CompartmentData,
  layout: ICompartmentLayout,
  editingPart: CompartmentEditingPart,
  height: number,
): void {
  const width = layout.headerRect.width;
  const colors = resolveCompartmentColors(data);
  g.clear();
  // 先填底色；头区顶部圆角 + 底部方形，避免头区底色盖住外框描边或露出圆角缺口
  g.roundRect(0, 0, width, height, 8).fill({ color: hexToNum(colors.fill) });
  if (colors.headerBg !== colors.fill) {
    const headerH = layout.headerRect.height;
    g.roundRect(0, 0, width, headerH, 8).fill({ color: hexToNum(colors.headerBg) });
    if (headerH > 8) {
      g.rect(0, 8, width, headerH - 8).fill({ color: hexToNum(colors.headerBg) });
    }
  }
  // 描边与分割线始终最后画，压在头区底色之上
  g.roundRect(0, 0, width, height, 8).stroke({
    width: data.borderWidth ?? 1.5,
    color: hexToNum(colors.border),
  });
  for (const y of layout.dividerYs) {
    g.rect(0, y, width, 1).fill({ color: hexToNum(colors.border) });
  }
  if (data.variant !== 'entity') return;
  // ER 行徽标（编辑该栏时隐藏，textarea 独占视觉）
  layout.sectionRects.forEach((rect, section) => {
    if (editingPart === section) return;
    const rows = (data.sections[section] ?? '').split('\n');
    rows.forEach((row, i) => {
      const y = rect.y + SECTION_PAD_Y + i * SECTION_LINE_H;
      if (y + 14 > height) return;
      const parsed = parseEntityRow(row);
      parsed.badges.forEach((badge, k) => {
        g.roundRect(COMPARTMENT_PAD_X + k * 24, y + 2, 22, 14, 3).fill({
          color: hexToNum(badge === 'PK' ? colors.badgePkBg : colors.badgeFkBg),
        });
      });
    });
  });
}

function addText(
  layer: Container,
  text: string,
  x: number,
  y: number,
  style: Record<string, unknown>,
  anchorX = 0,
  anchorY = 0,
): Text | null {
  if (text.length === 0) return null;
  const node = new Text({
    text,
    style: {
      fontFamily: CANVAS_FONT_SANS,
      fill: hexToNum(defaultTextColor()),
      ...style,
    } as never,
  });
  node.anchor.set(anchorX, anchorY);
  node.position.set(x, y);
  layer.addChild(node);
  return node;
}

export function renderCompartmentText(
  layer: Container,
  data: CompartmentData,
  layout: ICompartmentLayout,
  editingPart: CompartmentEditingPart,
  height: number,
): void {
  for (const child of layer.removeChildren()) child.destroy();
  const colors = resolveCompartmentColors(data);
  const width = layout.headerRect.width;
  const mutedStyle = { fontSize: STEREOTYPE_TEXT_SIZE, fill: hexToNum(colors.muted) };
  const headerStyle = {
    fontSize: HEADER_TEXT_SIZE,
    fontWeight: '600',
    fill: hexToNum(colors.headerText),
  };
  // 构造型与 header 分行渲染：表头编辑只覆盖 headerTextRect（其上方构造型区
  // 不重叠），因此编辑表头时保留 «interface»，只隐藏被编辑器接管的 header。
  if (layout.stereotypeRect) {
    addText(
      layer,
      '«' + (data.stereotype ?? '').trim() + '»',
      width / 2,
      layout.stereotypeRect.y + layout.stereotypeRect.height / 2,
      mutedStyle,
      0.5,
      0.5,
    );
  }
  if (editingPart !== 'header') {
    addText(
      layer,
      data.header,
      width / 2,
      layout.headerTextRect.y + layout.headerTextRect.height / 2,
      headerStyle,
      0.5,
      0.5,
    );
  }
  if (data.variant === 'class') {
    layout.sectionRects.forEach((rect, section) => {
      if (editingPart === section) return;
      // 先判定裁剪：整栏落在外框下方时不挂文字（避免无 mask 的文字画到框外）
      const clip = sectionClipRect(rect, width, height);
      if (clip.height <= 0) return;
      const node = addText(
        layer,
        data.sections[section] ?? '',
        COMPARTMENT_PAD_X,
        rect.y + SECTION_PAD_Y,
        {
          fontSize: CLASS_TEXT_SIZE,
          lineHeight: SECTION_LINE_H,
          fill: hexToNum(colors.bodyText),
          wordWrap: true,
          wordWrapWidth: Math.max(0, width - COMPARTMENT_PAD_X * 2),
        },
      );
      if (!node) return;
      const mask = new Graphics();
      mask.rect(clip.x, clip.y, clip.width, clip.height).fill({ color: 0xffffff });
      layer.addChild(mask);
      node.mask = mask;
    });
    return;
  }
  layout.sectionRects.forEach((rect, section) => {
    if (editingPart === section) return;
    const rows = (data.sections[section] ?? '').split('\n');
    rows.forEach((row, i) => {
      const y = rect.y + SECTION_PAD_Y + i * SECTION_LINE_H;
      if (y + SECTION_LINE_H > height) return;
      const parsed = parseEntityRow(row);
      if (parsed.name.length === 0 && parsed.badges.length === 0) return;
      const badgeStyle = {
        fontSize: 9,
        fontWeight: '600',
        fill: hexToNum(colors.badgePkText),
      };
      parsed.badges.forEach((badge, k) => {
        addText(
          layer,
          badge,
          COMPARTMENT_PAD_X + k * 24 + 11,
          y + 9,
          {
            ...badgeStyle,
            fill: hexToNum(badge === 'PK' ? colors.badgePkText : colors.badgeFkText),
          },
          0.5,
          0.5,
        );
      });
      const nameX = COMPARTMENT_PAD_X + parsed.badges.length * 24 + (parsed.badges.length ? 4 : 0);
      addText(layer, parsed.name, nameX, y, {
        fontSize: CLASS_TEXT_SIZE,
        lineHeight: SECTION_LINE_H,
        fill: hexToNum(colors.bodyText),
      });
      addText(
        layer,
        parsed.typeText,
        width - COMPARTMENT_PAD_X,
        y,
        { fontSize: 11, lineHeight: SECTION_LINE_H, fill: hexToNum(colors.muted) },
        1,
        0,
      );
    });
  });
}
