import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Code2, Info, Layers, XCircle } from 'lucide-react';
import { api } from '../api/client';
import type { DbtNodeSummary, ProjectAnalysisReport } from '../types';

const LAYER_ORDER: Array<{ key: DbtNodeSummary['layer']; label: string }> = [
  { key: 'raw', label: 'Raw Sources (Snowflake)' },
  { key: 'staging', label: 'Staging Views / Tables' },
  { key: 'dim', label: 'Dimensions' },
  { key: 'fct', label: 'Facts (Incremental & Core)' },
  { key: 'supp', label: 'Supplemental' },
  { key: 'governance', label: 'Tests, Snapshots & Analyses' },
];

export function PipelinePage() {
  const [report, setReport] = useState<ProjectAnalysisReport | null>(null);
  const [selectedNode, setSelectedNode] = useState<DbtNodeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getProjectAnalysis()
      .then((res) => {
        setReport(res);
        setSelectedNode(res.nodes.find((n) => n.name === 'fct_ratings') ?? res.nodes[0] ?? null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dbt analysis'));
  }, []);

  if (error) return <div className="panel error-banner">{error}</div>;
  if (!report) return <div className="loading-state">Analyzing dbt/netflix project files...</div>;

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div>
          <h1>dbt &amp; Snowflake Pipeline Analysis</h1>
          <p className="muted">
            Live static &amp; manifest analysis of <code>dbt/netflix</code> targeting{' '}
            <strong>
              {report.warehouseTarget.database}.{report.warehouseTarget.defaultSchema}
            </strong>{' '}
            on {report.warehouseTarget.adapter} ({report.warehouseTarget.warehouse}).
          </p>
        </div>
        <div className="badge-row">
          <span className="pill pill-emerald">
            <CheckCircle2 size={13} /> {report.compileSummary.models} Models · {report.compileSummary.tests} Tests
          </span>
          <span className="pill">dbt {report.dbtVersionLog}</span>
        </div>
      </div>

      <section className="panel">
        <div className="panel-header">
          <h2>
            <Layers size={18} /> Lineage &amp; Model Layers
          </h2>
          <span className="muted">Click any node to inspect SQL, materialization, and dependencies</span>
        </div>

        <div className="lineage-columns">
          {LAYER_ORDER.map((col) => {
            const items = report.nodes.filter((n) => n.layer === col.key);
            return (
              <div key={col.key} className="lineage-col">
                <div className="lineage-col-title">{col.label}</div>
                <div className="lineage-nodes">
                  {items.map((node) => {
                    const isSelected = selectedNode?.id === node.id;
                    const isConnected =
                      selectedNode &&
                      (selectedNode.dependsOn.includes(node.id) || selectedNode.referencedBy.includes(node.id));
                    return (
                      <button
                        type="button"
                        key={node.id}
                        className={`dag-node ${isSelected ? 'selected' : ''} ${isConnected ? 'connected' : ''}`}
                        onClick={() => setSelectedNode(node)}
                      >
                        <div className="dag-node-top">
                          <span className={`node-type type-${node.resourceType}`}>{node.resourceType}</span>
                          <span className="mono muted">{node.materialization}</span>
                        </div>
                        <strong>{node.name}</strong>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="two-col-grid">
        <div className="panel">
          <div className="panel-header">
            <h2>
              <Code2 size={18} /> Node Inspector: {selectedNode?.name ?? 'Select a node'}
            </h2>
            {selectedNode && <span className="mono muted">{selectedNode.filePath}</span>}
          </div>
          {selectedNode && (
            <div className="inspector-body">
              <div className="tag-row">
                <span className="pill">Materialization: {selectedNode.materialization}</span>
                <span className="pill">Upstream: {selectedNode.dependsOn.length}</span>
                <span className="pill">Downstream: {selectedNode.referencedBy.length}</span>
              </div>
              <pre className="code-block">
                <code>{selectedNode.sqlPreview || '// Source defined in models/staging/source.yml'}</code>
              </pre>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>Automated Project Audit Findings</h2>
            <span className="badge">{report.diagnostics.length} Issues Detected</span>
          </div>
          <div className="diagnostics-list">
            {report.diagnostics.map((d) => (
              <div key={d.id} className={`diagnostic-card sev-${d.severity}`}>
                <div className="diagnostic-head">
                  {d.severity === 'error' ? (
                    <XCircle size={17} />
                  ) : d.severity === 'warning' ? (
                    <AlertTriangle size={17} />
                  ) : (
                    <Info size={17} />
                  )}
                  <strong>{d.title}</strong>
                </div>
                <div className="mono muted">{d.filePath}</div>
                <p>{d.description}</p>
                <p className="diagnostic-fix">
                  <strong>Fix:</strong> {d.recommendation}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
