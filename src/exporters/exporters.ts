import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import {
  ELEMENT_TYPES,
  ElementType,
  ProductionEntity,
  Project,
  ScriptElement,
  ScriptTag,
  StoryboardPanel,
  WorkspaceSnapshot,
  exportAuthor,
  exportCredit,
  formatProjectLabel,
  formatRatioLabel,
  shotTypeLabel,
} from '../types/models';
import {
  buildProjectStats,
  collectKnownCharacterNames,
  findCharacterMatches,
  formatRuntime,
  formatTimestamp,
  resolveSceneHeadingForLink,
  safeFileBase,
  titleCaseCharacter,
} from '../lib/domain';
import { ELEMENT_COLORS } from '../lib/theme';
import {
  blobToDataUrl,
  getLocalMediaBlob,
  listAllLocalMedia,
  saveLocalMediaBlob,
} from '../storage/localMedia';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Exports a Screenplay PDF matching the in-app Light theme colors, bolding, italics,
 * balanced centered dialogue (17% left + 17% right margins), right-aligned shots/transitions,
 * and automatic title-case bold character mentions in Action and Dialogue.
 */
export function exportScreenplayPdf(
  project: Project,
  elements: ScriptElement[],
  entities: ProductionEntity[],
  watermark = false
) {
  const colors = ELEMENT_COLORS.LIGHT;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = 595;
  const pageH = 842;
  const margin = 54;
  const contentW = pageW - margin * 2;
  const bottom = pageH - margin - 20;

  // Title page
  doc.setFont('courier', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...hexToRgb(colors.SCENE_HEADING));
  doc.text(project.title.toUpperCase(), pageW / 2, 270, { align: 'center', maxWidth: contentW });

  doc.setFont('courier', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(...hexToRgb(colors.ACTION));
  const author = exportAuthor(project);
  if (author) doc.text(author, pageW / 2, 330, { align: 'center' });

  doc.setTextColor(...hexToRgb(colors.PARENTHETICAL));
  doc.setFontSize(10.5);
  doc.text(`${formatProjectLabel(project.format)} | ${formatRatioLabel(project.aspectRatio)}`, pageW / 2, pageH - 140, { align: 'center' });
  const credits = [project.genre?.trim(), project.team?.trim()].filter(Boolean).join(' · ');
  if (credits) doc.text(credits, pageW / 2, pageH - 122, { align: 'center' });
  doc.text(`FLEXDrafts | ${formatTimestamp(Date.now())}`, pageW / 2, pageH - (credits ? 104 : 122), { align: 'center' });

  // Script pages
  let scriptPage = 1;
  doc.addPage();
  let y = margin;

  const drawPageFooter = () => {
    if (watermark) {
      doc.setTextColor(210, 214, 210);
      doc.setFont('courier', 'bold');
      doc.setFontSize(46);
      doc.text('FLEXDrafts', pageW / 2, pageH / 2, { align: 'center', angle: 32 });
    }
    doc.setFont('courier', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(100, 105, 110);
    doc.text(`${scriptPage}.`, pageW / 2, pageH - 28, { align: 'center' });
  };

  const sorted = [...elements].sort((a, b) => a.orderIndex - b.orderIndex);
  const knownChars = collectKnownCharacterNames(entities, sorted);
  const charRgb = hexToRgb(colors.CHARACTER);

  for (const el of sorted) {
    const raw = el.content.trim();
    if (!raw && el.type !== 'SCENE_HEADING') continue;
    let text = raw;
    if (el.type === 'SCENE_HEADING') text = (raw || `SCENE ${el.sceneNumber ?? '?'}`).toUpperCase();
    else if (el.type === 'CHARACTER' || el.type === 'TRANSITION' || el.type === 'SHOT') text = raw.toUpperCase();
    else if (el.type === 'PARENTHETICAL') text = `(${raw})`;

    const baseRgb = hexToRgb(colors[el.type]);
    const isBold = el.type === 'SCENE_HEADING' || el.type === 'CHARACTER' || el.type === 'SHOT';
    const isItalic = el.type === 'DIALOGUE';
    const fontStyle = isBold ? 'bold' : isItalic ? 'italic' : 'normal';

    let leftIndent = 0;
    let rightIndent = 0;
    let spaceBefore = 8;
    let spaceAfter = 2;
    let align: 'left' | 'center' | 'right' = 'left';

    if (el.type === 'SCENE_HEADING') { spaceBefore = 14; spaceAfter = 3; align = 'left'; }
    else if (el.type === 'ACTION') { spaceBefore = 9; spaceAfter = 2; align = 'left'; }
    else if (el.type === 'CHARACTER') { spaceBefore = 12; spaceAfter = 1; align = 'center'; }
    else if (el.type === 'PARENTHETICAL') { leftIndent = contentW * 0.17; rightIndent = contentW * 0.17; spaceBefore = 1; spaceAfter = 1; align = 'center'; }
    else if (el.type === 'DIALOGUE') { leftIndent = contentW * 0.17; rightIndent = contentW * 0.17; spaceBefore = 2; spaceAfter = 8; align = 'center'; }
    else if (el.type === 'SHOT') { spaceBefore = 8; spaceAfter = 2; align = 'right'; }
    else if (el.type === 'TRANSITION') { spaceBefore = 10; spaceAfter = 8; align = 'right'; }

    const availW = Math.max(80, contentW - leftIndent - rightIndent);
    doc.setFont('courier', fontStyle);
    doc.setFontSize(11.5);
    const wrapped: string[] = doc.splitTextToSize(text, availW);
    const lineH = 15;
    const needed = spaceBefore + wrapped.length * lineH + spaceAfter;

    if (y > margin && y + needed > bottom) {
      drawPageFooter();
      doc.addPage();
      scriptPage += 1;
      y = margin;
    }
    if (y > margin) y += spaceBefore;

    for (const rowText of wrapped) {
      const hasMentions = (el.type === 'ACTION' || el.type === 'DIALOGUE') && knownChars.length > 0;
      const matches = hasMentions ? findCharacterMatches(rowText, knownChars) : [];
      if (matches.length === 0) {
        doc.setFont('courier', fontStyle);
        doc.setTextColor(...baseRgb);
        const x = align === 'center' ? margin + leftIndent + availW / 2 : align === 'right' ? pageW - margin - rightIndent : margin + leftIndent;
        doc.text(rowText, x, y + 11, { align });
      } else {
        // Render segment by segment so character names appear title-cased, bold (bolditalic in dialogue), and terracotta!
        const rowW = doc.getTextWidth(rowText);
        let curX = align === 'center'
          ? margin + leftIndent + (availW - rowW) / 2
          : align === 'right'
            ? pageW - margin - rightIndent - rowW
            : margin + leftIndent;
        let cursor = 0;
        for (const m of matches) {
          if (m.start > cursor) {
            const before = rowText.slice(cursor, m.start);
            doc.setFont('courier', fontStyle);
            doc.setTextColor(...baseRgb);
            doc.text(before, curX, y + 11);
            curX += doc.getTextWidth(before);
          }
          const titled = titleCaseCharacter(rowText.slice(m.start, m.end));
          doc.setFont('courier', el.type === 'DIALOGUE' ? 'bolditalic' : 'bold');
          doc.setTextColor(...charRgb);
          doc.text(titled, curX, y + 11);
          curX += doc.getTextWidth(titled);
          cursor = m.end;
        }
        if (cursor < rowText.length) {
          const tail = rowText.slice(cursor);
          doc.setFont('courier', fontStyle);
          doc.setTextColor(...baseRgb);
          doc.text(tail, curX, y + 11);
        }
      }
      y += lineH;
    }
    y += spaceAfter;
  }

  drawPageFooter();
  doc.save(`${safeFileBase(project.title)}_screenplay.pdf`);
}

export async function exportStoryboardPdf(
  project: Project,
  elements: ScriptElement[],
  panels: StoryboardPanel[]
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = 595;
  const pageH = 842;
  const margin = 30;
  const gutter = 10;
  const cols = 2;
  const rows = 3;
  const perPage = cols * rows;
  const cellW = (pageW - margin * 2 - gutter) / cols;
  const gridTop = margin + 46;
  const cellH = (pageH - gridTop - margin - 20 - gutter * 2) / rows;
  const sorted = [...panels].sort((a, b) => a.orderIndex - b.orderIndex);
  const totalPages = Math.max(1, Math.ceil(sorted.length / perPage));

  for (let p = 0; p < totalPages; p++) {
    if (p > 0) doc.addPage();
    doc.setFont('courier', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(45, 122, 79);
    doc.text(project.title.toUpperCase(), margin, margin + 16);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(90, 95, 100);
    doc.text(`STORYBOARD · ${formatRatioLabel(project.aspectRatio)} · ${exportAuthor(project) || 'FLEXDrafts'}`, margin, margin + 30);
    doc.text(`Page ${p + 1} of ${totalPages}`, pageW - margin, margin + 30, { align: 'right' });

    for (let slot = 0; slot < perPage; slot++) {
      const idx = p * perPage + slot;
      const item = sorted[idx];
      if (!item) break;
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const x = margin + col * (cellW + gutter);
      const y = gridTop + row * (cellH + gutter);
      doc.setDrawColor(185, 195, 188);
      doc.rect(x, y, cellW, cellH);

      const imgH = cellH - 72;
      const blob = await getLocalMediaBlob(item.imageRef);
      if (blob) {
        try {
          const dataUrl = await blobToDataUrl(blob);
          const fmt = blob.type.includes('png') ? 'PNG' : 'JPEG';
          doc.addImage(dataUrl, fmt, x + 6, y + 6, cellW - 12, imgH);
        } catch {
          // skip unreadable image
        }
      } else {
        doc.setFontSize(9);
        doc.setTextColor(150, 155, 152);
        doc.text(`${shotTypeLabel(item.shotType)} · ${item.cameraMovement}`, x + cellW / 2, y + imgH / 2, { align: 'center' });
      }
      doc.setFont('courier', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(14, 126, 140);
      doc.text(`#${idx + 1}  ${shotTypeLabel(item.shotType).toUpperCase()} · ${item.cameraMovement.toUpperCase()} · ${item.durationSec}s`, x + 6, y + imgH + 18, { maxWidth: cellW - 12 });
      doc.setTextColor(45, 122, 79);
      doc.text(resolveSceneHeadingForLink(item.linkedSceneId, elements)?.content?.trim() || 'Unlinked panel', x + 6, y + imgH + 30, { maxWidth: cellW - 12 });
      doc.setFont('courier', 'normal');
      doc.setTextColor(74, 85, 96);
      doc.text(item.description || 'No description', x + 6, y + imgH + 44, { maxWidth: cellW - 12 });
    }
  }
  doc.save(`${safeFileBase(project.title)}_storyboard.pdf`);
}

/**
 * Exports the whole Stats page — snapshot, runtime, script, storyboard and shots — as a single
 * PDF, in the same order and with the same de-duplicated numbers the app shows.
 */
export function exportStatsPdf(
  project: Project,
  elements: ScriptElement[],
  panels: StoryboardPanel[],
  entities: ProductionEntity[]
) {
  const stats = buildProjectStats(project, elements, panels, entities);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 50;
  const push = (text: string, bold = false, size = 10.5, color: [number, number, number] = [45, 52, 58]) => {
    if (y > 780) { doc.addPage(); y = 50; }
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines: string[] = doc.splitTextToSize(text, 495);
    for (const l of lines) {
      if (y > 780) { doc.addPage(); y = 50; }
      doc.text(l, 50, y);
      y += size * 1.4;
    }
  };
  const heading = (text: string) => {
    y += 8;
    push(text.toUpperCase(), true, 11, [194, 94, 42]);
  };

  push(project.title.toUpperCase(), true, 16, [45, 122, 79]);
  push(`STATISTICS · ${exportAuthor(project) || 'FLEXDrafts'}`, false, 9.5, [100, 110, 105]);
  y += 6;

  heading('Production snapshot');
  push(`Scenes: ${stats.sceneCount} | Shots: ${stats.shotCount} | Panels: ${stats.panelCount} | Pages: ${stats.pageCount}`);
  push(
    `Characters: ${stats.characterCount} (${stats.speakingCharacterCount} speaking) | Dialogue lines: ${stats.dialogueCount}`
  );
  push(`Locations in script: ${stats.scriptLocationCount} | Locations in Kit: ${stats.kitLocationCount}`);

  heading('Runtime & pacing');
  push(
    `Script estimate: ${stats.pageCount > 0 ? `${stats.scriptRuntimeMinutes} min (${stats.pageCount} pages)` : 'no script yet'}`
  );
  push(
    `Storyboard total: ${formatRuntime(stats.storyboardRuntimeSeconds)} (${stats.panelCount} panels) | Average per panel: ${stats.panelDurationAvgSec}s`
  );

  heading('Script — element breakdown');
  push(ELEMENT_TYPES.map((t) => `${t.label}: ${stats.elementCounts[t.value] ?? 0}`).join(' | '));

  heading('Dialogue by character');
  if (stats.dialoguesPerCharacter.length === 0) {
    push('No dialogue written yet.', false, 10, [145, 145, 145]);
  } else {
    stats.dialoguesPerCharacter.forEach((c, idx) => {
      push(`${idx + 1}. ${c.name} — ${c.lineCount} line${c.lineCount === 1 ? '' : 's'} · ${c.wordCount} word${c.wordCount === 1 ? '' : 's'} (${Math.round(c.share * 100)}%)`, true, 10, [27, 31, 59]);
      let lastSceneKey = '__NONE__';
      c.lines.forEach((line, lineIdx) => {
        const sceneKey = `${line.sceneNumber ?? ''}::${line.sceneHeading ?? ''}`;
        if (sceneKey !== lastSceneKey) {
          lastSceneKey = sceneKey;
          const sceneLabel = line.sceneHeading
            ? `${line.sceneNumber ? `Sc. ${line.sceneNumber} — ` : ''}${line.sceneHeading}`
            : 'Not inside a scene yet';
          push(`  ${sceneLabel}`, true, 9, [70, 70, 70]);
        }
        if (line.parenthetical) {
          push(`    (${line.parenthetical})`, false, 8.5, [130, 130, 130]);
        }
        push(`   ${lineIdx + 1}. ${line.text}`, false, 9.5, [60, 60, 65]);
      });
    });
  }

  heading('Locations in script');
  if (stats.scenesPerLocation.length === 0) {
    push('No scene headings yet.', false, 10, [145, 145, 145]);
  } else {
    stats.scenesPerLocation.forEach((l) => push(`${l.name}: ${l.count} scene${l.count === 1 ? '' : 's'}`));
  }

  heading('Character appearances (action & dialogue)');
  if (stats.characterMentions.length === 0) {
    push('No character mentions in action or dialogue yet.', false, 10, [145, 145, 145]);
  } else {
    stats.characterMentions.forEach((m) => {
      push(`${m.name}: ${m.totalCount} total (${m.actionCount} act · ${m.dialogueCount} dia)`, true, 10);
      m.lines.forEach((l) => push(`  [${l.type === 'ACTION' ? 'ACT' : 'DIA'}] ${l.sceneNumber ? `Sc.${l.sceneNumber} ` : ''}${l.text}`, false, 9));
    });
  }

  heading('Storyboard & camera');
  push(`Completed: ${stats.completedPanelCount} of ${stats.panelCount} | Saved art: ${stats.panelsWithArtCount} of ${stats.panelCount}`);
  push(`Shot types: ${stats.panelShotTypes.map((e) => `${e.name} ×${e.count}`).join(' · ') || 'no panels yet'}`);
  push(`Camera movements: ${stats.panelMovements.map((e) => `${e.name} ×${e.count}`).join(' · ') || 'no panels yet'}`);

  heading('Shots — coverage');
  push(`With dialogue: ${stats.shots.filter((s) => s.dialogueCount > 0).length} of ${stats.shotCount}`);
  push(`Locations covered: ${stats.shotsPerLocation.length} of ${stats.scriptLocationCount}`);

  heading('Shots by location');
  if (stats.shotsPerLocation.length === 0) {
    push('No shots yet.', false, 10, [145, 145, 145]);
  } else {
    stats.shotsPerLocation.forEach((e) => push(`${e.name}: ${e.count} shots`));
  }

  const byScene = new Map<string, number>();
  stats.shots.forEach((s) => {
    const key = s.sceneHeading || 'Not inside a scene yet';
    byScene.set(key, (byScene.get(key) ?? 0) + 1);
  });
  heading('Shots by scene');
  if (byScene.size === 0) {
    push('No shots yet.', false, 10, [145, 145, 145]);
  } else {
    Array.from(byScene.entries())
      .sort((a, b) => b[1] - a[1])
      .forEach(([name, count]) => push(`${name}: ${count} shot${count === 1 ? '' : 's'}`));
  }

  const bySpeaker = new Map<string, number>();
  stats.shots.forEach((s) => s.speakers.forEach((sp) => bySpeaker.set(sp.name, (bySpeaker.get(sp.name) ?? 0) + sp.dialogueCount)));
  heading('Characters under shots');
  if (bySpeaker.size === 0) {
    push('No dialogue under any shot yet.', false, 10, [145, 145, 145]);
  } else {
    Array.from(bySpeaker.entries())
      .sort((a, b) => b[1] - a[1])
      .forEach(([name, count]) => push(`${name}: ${count} line${count === 1 ? '' : 's'}`));
  }

  doc.save(`${safeFileBase(project.title)}_stats.pdf`);
}

export function exportCharacterDialoguePdf(
  project: Project,
  character: {
    name: string;
    lineCount: number;
    wordCount: number;
    share: number;
    lines: Array<{
      sceneNumber: number | null;
      sceneHeading: string | null;
      parenthetical: string | null;
      text: string;
    }>;
  }
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxW = pageW - margin * 2;
  let y = 52;

  const ensure = (h: number) => {
    if (y + h > pageH - 48) {
      doc.addPage();
      y = 52;
    }
  };

  doc.setFont('courier', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(27, 31, 59);
  doc.text(project.title, margin, y, { maxWidth: maxW });
  y += 20;

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(194, 94, 42);
  doc.text(`DIALOGUE SIDES · ${character.name}`, margin, y);
  y += 14;

  doc.setFont('courier', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(95, 95, 95);
  const author = exportAuthor(project);
  const summary = `${character.lineCount} line${character.lineCount === 1 ? '' : 's'} · ${character.wordCount} word${character.wordCount === 1 ? '' : 's'} · ${Math.round(character.share * 100)}% of script`;
  doc.text(author ? `${summary} · ${author}` : summary, margin, y, { maxWidth: maxW });
  y += 18;

  if (character.lines.length === 0) {
    doc.setTextColor(145, 145, 145);
    doc.text('No dialogue written yet.', margin, y);
  } else {
    let lastSceneKey = '__NONE__';
    character.lines.forEach((line, idx) => {
      const sceneKey = `${line.sceneNumber ?? ''}::${line.sceneHeading ?? ''}`;
      if (sceneKey !== lastSceneKey) {
        lastSceneKey = sceneKey;
        ensure(32);
        y += idx === 0 ? 4 : 10;
        doc.setDrawColor(215, 215, 215);
        doc.line(margin, y - 6, pageW - margin, y - 6);
        doc.setFont('courier', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(70, 70, 70);
        const label = line.sceneHeading
          ? `${line.sceneNumber ? `SCENE ${line.sceneNumber} — ` : ''}${line.sceneHeading}`
          : 'NOT INSIDE A SCENE YET';
        const hLines = doc.splitTextToSize(label.toUpperCase(), maxW);
        doc.text(hLines, margin, y + 4);
        y += hLines.length * 13 + 6;
      }

      if (line.parenthetical) {
        ensure(16);
        doc.setFont('courier', 'italic');
        doc.setFontSize(9.5);
        doc.setTextColor(120, 120, 120);
        const pLines = doc.splitTextToSize(`(${line.parenthetical})`, maxW - 18);
        doc.text(pLines, margin + 18, y);
        y += pLines.length * 12 + 1;
      }

      doc.setFont('courier', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(32, 32, 36);
      const dLines = doc.splitTextToSize(`${idx + 1}. ${line.text}`, maxW - 12);
      ensure(dLines.length * 13 + 8);
      doc.text(dLines, margin + 12, y);
      y += dLines.length * 13 + 6;
    });
  }

  const safeTitle = safeFileBase(project.title);
  const safeChar = safeFileBase(character.name);
  doc.save(`${safeTitle}_dialogue_${safeChar}.pdf`);
}

export function exportShotsPdf(project: Project, elements: ScriptElement[]) {
  const stats = buildProjectStats(project, elements, [], []);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 50;
  doc.setFont('courier', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(14, 126, 140);
  doc.text(`${project.title.toUpperCase()} — SHOT LIST`, 50, y);
  y += 20;
  doc.setFont('courier', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 110, 105);
  doc.text(exportCredit(project), 50, y);
  y += 16;
  doc.setFontSize(10);
  stats.shots.forEach((s) => {
    if (y > 780) { doc.addPage(); y = 50; }
    doc.setFont('courier', 'bold');
    doc.setTextColor(14, 126, 140);
    doc.text(`#${s.index + 1}  ${s.label}`, 50, y); y += 14;
    doc.setFont('courier', 'normal');
    doc.setTextColor(74, 85, 96);
    doc.text(`Scene: ${s.sceneHeading || 'No scene yet'} · Dialogue: ${s.dialogueCount}`, 62, y, { maxWidth: 480 }); y += 14;
    if (s.detail) { doc.text(`Detail: ${s.detail}`, 62, y, { maxWidth: 480 }); y += 14; }
    y += 6;
  });
  doc.save(`${safeFileBase(project.title)}_shots.pdf`);
}

export function exportTxt(project: Project, elements: ScriptElement[]) {
  const header: string[] = [project.title.toUpperCase()];
  const author = exportAuthor(project);
  if (author) header.push(author);
  for (const credit of [project.genre?.trim(), project.team?.trim()]) {
    if (credit) header.push(credit);
  }
  header.push('Exported from FLEXDrafts', '', '='.repeat(62), '');
  const lines = [...elements]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((e) => {
      if (e.type === 'PARENTHETICAL') return `    (${e.content})`;
      if (e.type === 'CHARACTER') return `\n        ${e.content.toUpperCase()}`;
      if (e.type === 'DIALOGUE') return `    ${e.content}`;
      if (e.type === 'SCENE_HEADING') return `\n${e.content.toUpperCase()}`;
      return e.content;
    });
  downloadBlob(new Blob([[...header, ...lines].join('\n')], { type: 'text/plain;charset=utf-8' }), `${safeFileBase(project.title)}.txt`);
}

export function exportFdx(project: Project, elements: ScriptElement[]) {
  const typeMap: Record<ElementType, string> = {
    SCENE_HEADING: 'Scene Heading',
    ACTION: 'Action',
    CHARACTER: 'Character',
    DIALOGUE: 'Dialogue',
    PARENTHETICAL: 'Parenthetical',
    TRANSITION: 'Transition',
    SHOT: 'Shot',
  };
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = [...elements]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((e) => `    <Paragraph Type="${typeMap[e.type]}"><Text>${esc(e.content)}</Text></Paragraph>`)
    .join('\n');
  const titlePage = [
    '  <TitlePage>',
    '    <Content>',
    `      <Paragraph Type="Title"><Text>${esc(project.title)}</Text></Paragraph>`,
    `      <Paragraph Type="Author"><Text>${esc(exportAuthor(project) || 'FLEXDrafts')}</Text></Paragraph>`,
    '    </Content>',
    '  </TitlePage>',
  ].join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<FinalDraft DocumentType="Script" Template="No" Version="1">\n  <Content>\n${body}\n  </Content>\n${titlePage}\n</FinalDraft>`;
  downloadBlob(new Blob([xml], { type: 'application/xml;charset=utf-8' }), `${safeFileBase(project.title)}.fdx`);
}

export function parseFdx(xmlText: string, projectId: string): ScriptElement[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const reverseMap: Record<string, ElementType> = {
    'Scene Heading': 'SCENE_HEADING',
    Action: 'ACTION',
    Character: 'CHARACTER',
    Dialogue: 'DIALOGUE',
    Parenthetical: 'PARENTHETICAL',
    Transition: 'TRANSITION',
    Shot: 'SHOT',
  };
  const nodes = Array.from(doc.querySelectorAll('Paragraph')).filter((p) => {
    // TitlePage metadata (Title / Author) is not script content.
    const t = p.getAttribute('Type') || '';
    return t !== 'Title' && t !== 'Author';
  });
  let sceneNum = 0;
  return nodes.map((p, idx) => {
    const type = reverseMap[p.getAttribute('Type') || 'Action'] ?? 'ACTION';
    const content = Array.from(p.querySelectorAll('Text')).map((t) => t.textContent ?? '').join('');
    if (type === 'SCENE_HEADING') sceneNum += 1;
    return {
      id: crypto.randomUUID(),
      projectId,
      orderIndex: idx,
      type,
      content,
      sceneNumber: type === 'SCENE_HEADING' ? sceneNum : null,
    };
  });
}

/** Portable .flexdraft project zip (JSON + local media) compatible with Android FLEXDrafts! */
export async function exportFlexDraftFile(
  project: Project,
  elements: ScriptElement[],
  panels: StoryboardPanel[],
  entities: ProductionEntity[],
  tags: ScriptTag[]
) {
  const zip = new JSZip();
  const mediaFolder = zip.folder('media');
  const payloadPanels = [];
  for (const p of panels) {
    const blob = await getLocalMediaBlob(p.imageRef);
    let mediaFile: string | null = null;
    if (blob && mediaFolder && p.imageRef) {
      mediaFile = `media/${p.imageRef}`;
      zip.file(mediaFile, blob);
    }
    payloadPanels.push({
      ...p,
      imagePath: mediaFile,
      imageRef: p.imageRef,
    });
  }
  const payloadEntities = [];
  for (const e of entities) {
    const blob = await getLocalMediaBlob(e.imageRef);
    let mediaFile: string | null = null;
    if (blob && mediaFolder && e.imageRef) {
      mediaFile = `media/${e.imageRef}`;
      zip.file(mediaFile, blob);
    }
    payloadEntities.push({
      ...e,
      imagePath: mediaFile,
      imageRef: e.imageRef,
    });
  }
  zip.file(
    'flexdraft.json',
    JSON.stringify({ format: 'FLEXDRAFT_PROJECT', version: 1, project, elements, panels: payloadPanels, entities: payloadEntities, tags }, null, 2)
  );
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `${safeFileBase(project.title)}.flexdraft`);
}

export async function exportMediaFolderZip() {
  const items = await listAllLocalMedia();
  const zip = new JSZip();
  for (const item of items) {
    zip.file(`FLEXDraft-Media/${item.key}`, item.blob);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `FLEXDraft-Media-${new Date().toISOString().slice(0, 10)}.zip`);
}

export async function importMediaFolderZip(file: File): Promise<number> {
  const zip = await JSZip.loadAsync(file);
  let count = 0;
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const clean = path.replace(/^FLEXDraft-Media\//, '').replace(/^media\//, '');
    if (!clean.includes('/')) continue;
    const blob = await entry.async('blob');
    await saveLocalMediaBlob(clean, blob);
    count += 1;
  }
  return count;
}

export async function exportFullBackupZip(snapshot: WorkspaceSnapshot) {
  const zip = new JSZip();
  zip.file('backup.json', JSON.stringify({ format: 'FLEXDRAFTS_BACKUP', version: 2, createdAt: Date.now(), ...snapshot }, null, 2));
  const media = await listAllLocalMedia();
  for (const m of media) zip.file(`media/${m.key}`, m.blob);
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `FLEXDrafts_backup_${new Date().toISOString().slice(0, 10)}.zip`);
}

export async function importFullBackupZip(file: File): Promise<WorkspaceSnapshot> {
  const zip = await JSZip.loadAsync(file);
  const jsonEntry = zip.file('backup.json') || zip.file('flexdraft.json');
  if (!jsonEntry) throw new Error('No backup.json or flexdraft.json found in zip.');
  const data = JSON.parse(await jsonEntry.async('text'));
  for (const [path, entry] of Object.entries(zip.files)) {
    if (!entry.dir && path.startsWith('media/')) {
      const key = path.slice('media/'.length);
      await saveLocalMediaBlob(key, await entry.async('blob'));
    }
  }
  if (data.project) {
    // Single .flexdraft import — assign fresh IDs so existing projects stay safe.
    const newPid = crypto.randomUUID();
    const elMap = new Map<string, string>();
    const entMap = new Map<string, string>();
    const elements: ScriptElement[] = (data.elements ?? []).map((e: ScriptElement) => {
      const id = crypto.randomUUID();
      elMap.set(e.id, id);
      return { ...e, id, projectId: newPid };
    });
    const entities: ProductionEntity[] = (data.entities ?? []).map((e: ProductionEntity) => {
      const id = crypto.randomUUID();
      entMap.set(e.id, id);
      return { ...e, id, projectId: newPid };
    });
    const panels: StoryboardPanel[] = (data.panels ?? []).map((p: StoryboardPanel) => ({
      ...p,
      id: crypto.randomUUID(),
      projectId: newPid,
      linkedSceneId: p.linkedSceneId ? elMap.get(p.linkedSceneId) ?? null : null,
      imageRef: p.imageRef ?? null,
      sceneData: typeof p.sceneData === 'string' ? p.sceneData : null,
    }));
    const tags: ScriptTag[] = (data.tags ?? []).map((t: ScriptTag) => ({
      ...t,
      id: crypto.randomUUID(),
      projectId: newPid,
      elementId: elMap.get(t.elementId) ?? t.elementId,
      entityId: entMap.get(t.entityId) ?? t.entityId,
    }));
    return {
      projects: [{ ...data.project, id: newPid, updatedAt: Date.now() }],
      elements,
      panels,
      entities,
      tags,
    };
  }
  return {
    projects: data.projects ?? [],
    elements: data.elements ?? [],
    panels: (data.panels ?? []).map((p: StoryboardPanel) => ({
      ...p,
      sceneData: typeof p.sceneData === 'string' ? p.sceneData : null,
    })),
    entities: data.entities ?? [],
    tags: data.tags ?? [],
  };
}
