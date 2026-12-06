import { useState } from 'react';
import toast from 'react-hot-toast';
import { errorMessage } from '../../api/client';
import { testCasesApi } from '../../api/endpoints';
import Modal from '../ui/Modal';

const SAMPLE = `title,description,priority,type,status,preconditions,tags,steps
"Login with SSO","Corporate SSO login",high,integration,ready,"SSO configured","auth; sso","Click Sign in with SSO => Redirected to IdP
Enter credentials => Back in the app, logged in"`;

export default function ImportDialog({ projectId, onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const submit = async () => {
    setBusy(true);
    try {
      const { data } = await testCasesApi.importCsv(projectId, file);
      setResult(data);
      if (data.imported) {
        toast.success(`Imported ${data.imported} test cases`);
        onImported();
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const downloadSample = () => {
    const url = URL.createObjectURL(new Blob([SAMPLE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'testledger-import-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      title="Import test cases from CSV"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {result ? 'Close' : 'Cancel'}
          </button>
          {!result && (
            <button className="btn btn-primary" disabled={!file || busy} onClick={submit}>
              {busy ? 'Importing…' : 'Import'}
            </button>
          )}
        </>
      }
    >
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          Columns: <code>title</code> (required), <code>description</code>, <code>priority</code>, <code>type</code>, <code>status</code>,{' '}
          <code>preconditions</code>, <code>postconditions</code>, <code>tags</code> (separated by ;) and <code>steps</code> (one per line,{' '}
          <code>action =&gt; expected</code>). Files exported from TestLedger can be re-imported as they are. Opens fine in Excel.
        </p>
        <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={downloadSample}>
          Download sample file
        </button>
        <input type="file" accept=".csv,text/csv" className="input" style={{ paddingTop: 5 }} onChange={(e) => setFile(e.target.files[0] ?? null)} />
        {result && (
          <div className={`alert ${result.failed ? 'alert-danger' : 'alert-info'}`}>
            <strong>
              {result.imported} imported, {result.failed} skipped
            </strong>
            {result.errors.map((e) => (
              <div key={e.row}>
                Row {e.row}: {e.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
