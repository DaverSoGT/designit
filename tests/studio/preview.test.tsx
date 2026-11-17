import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { generateDemo, employeeBrief, exportDesignArtifacts, DesignSpecSchema } from '../../src/core';
import { DesignPreview } from '../../src/studio/DesignPreview';

describe('controlled employee previews', () => {
  it('renders all six structural families with the complete interactive toolkit', async () => {
    const result = await generateDemo(employeeBrief, 'demo');
    expect(result.specs).toHaveLength(6);
    const markup = result.specs.map(spec => renderToStaticMarkup(<DesignPreview spec={spec} />));
    for (const [index, html] of markup.entries()) {
      expect(html).toContain(`data-family="${result.specs[index]!.layoutFingerprint.structure}"`);
      for (const label of ['Search employees', 'Team', 'Status', 'Add employee', 'Avery Stone']) expect(html).toContain(label);
    }
    expect(new Set(markup.map(html => html.match(/data-layout="([^"]+)"/)?.[1])).size).toBe(6);
    const taskHtml = markup[result.specs.findIndex(spec => spec.layoutFingerprint.structure === 'task-rail')]!;
    const overviewHtml = markup[result.specs.findIndex(spec => spec.layoutFingerprint.structure === 'top-dashboard')]!;
    expect(taskHtml.indexOf('Add employee')).toBeLessThan(taskHtml.indexOf('Search employees'));
    expect(overviewHtml.indexOf('WORKFORCE SNAPSHOT')).toBeLessThan(overviewHtml.indexOf('Search employees'));
    expect(result.diversity.ok).toBe(true);
    const artifacts = exportDesignArtifacts(result.specs[0], { revision: 1, selectedAt: '2026-01-01T00:00:00.000Z' });
    expect(DesignSpecSchema.parse(JSON.parse(artifacts.specJson)).id).toBe(result.specs[0]!.id);
    expect(artifacts.css).toContain('--color-accent:');
  });

  it('renders untrusted text as text, never executable HTML', async () => {
    const result = await generateDemo(employeeBrief, 'demo');
    const spec = DesignSpecSchema.parse({ ...result.specs[0], navigation: { ...result.specs[0]!.navigation, items: ['<script>alert(1)</script>'] } });
    const html = renderToStaticMarkup(<DesignPreview spec={spec} />);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
