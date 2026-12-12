import { useState, useCallback, useRef, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Copy, Check, ArrowLeft, QrCode, Flame, Users, FolderOpen, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DropZone } from '@/components/transfer/DropZone';
import { TransferItem } from '@/components/transfer/TransferItem';
import { TransferSummary } from '@/components/transfer/TransferSummary';
import { TransferHistory } from '@/components/transfer/TransferHistory';
import { RecipientList } from '@/components/transfer/RecipientList';
import { ConnectionDiagnostics } from '@/components/transfer/ConnectionDiagnostics';
import { SecurityPanel } from '@/components/transfer/SecurityPanel';
import { QRPairingModal } from '@/components/qr/QRPairingModal';
import { useRoom } from '@/hooks/useRoom';
import { useAppStore, selectActiveTransfers, selectCompletedTransfers } from '@/store/appStore';
import { buildRoomUrl } from '@/lib/utils';
import { APP_CONFIG } from '@shared/constants';

export default function TransferPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { state, actions } = useAppStore();

  const [copied, setCopied] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [fileError, setFileError] = useState('');
  const [queued, setQueued] = useState([]);
  const queuedRef = useRef([]);

  const {
    connectionStatus, peerCount, peerList, fingerprint, keyExchangeDone,
    roomInfo, hasTurn, sendFiles, pauseTransfer, resumeTransfer, cancelTransfer, getPrimaryPC,
  } = useRoom(roomId, 'sender');

  const roomUrl = buildRoomUrl(roomId);
  const hasPeers = peerCount > 0;
  const primaryPC = getPrimaryPC();
  const isReady = hasPeers && keyExchangeDone;
  const isSelfDest = roomInfo?.selfDestruct ?? false;
  const recipientLimit = Math.max(1, (roomInfo?.maxPeers ?? 10) - 1);
  const active = selectActiveTransfers(state);
  const completed = selectCompletedTransfers(state);

  useEffect(() => {
    if (!isReady || queuedRef.current.length === 0) return;
    const toSend = [...queuedRef.current];
    queuedRef.current = [];
    setQueued([]);
    sendFiles(toSend);
  }, [isReady, sendFiles]);

  const onFiles = useCallback((files) => {
    const oversized = files.filter((file) => file.size > APP_CONFIG.MAX_FILE_SIZE);
    const accepted = files.filter((file) => file.size <= APP_CONFIG.MAX_FILE_SIZE);
    setFileError(oversized.length
      ? `${oversized.map((file) => file.name).join(', ')} exceed the 10 GB per-file limit and were not added.`
      : '');
    if (accepted.length === 0) return;
    if (!isReady) {
      queuedRef.current = [...queuedRef.current, ...accepted];
      setQueued([...queuedRef.current]);
    } else {
      sendFiles(accepted);
    }
  }, [isReady, sendFiles]);

  async function copyLink() {
    await navigator.clipboard.writeText(roomUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <main className="nt-room-workspace" aria-label="Transfer room">
      <header className="nt-room-heading">
        <button onClick={() => navigate('/')} className="nt-room-back" aria-label="Back to home">
          <ArrowLeft size={17} aria-hidden />
        </button>
        <div className="nt-room-heading-copy">
          <div className="nt-room-title-line">
            <h1>Transfer room</h1>
            {isSelfDest && <span className="nt-room-one-time"><Flame size={12} /> One-time room</span>}
          </div>
          <p>Room <code>{roomId}</code></p>
        </div>
        <div className={`nt-room-presence ${hasPeers ? 'is-connected' : 'is-waiting'}`}>
          <span />
          {hasPeers ? `${peerCount} recipient${peerCount === 1 ? '' : 's'} connected` : 'Waiting for recipient'}
        </div>
      </header>

      <section className="nt-invite-panel" aria-labelledby="invite-heading">
        <div className="nt-invite-copy">
          <span className="nt-room-eyebrow">INVITATION</span>
          <h2 id="invite-heading">Share this room</h2>
          <p>Send the private link to the person receiving your files.</p>
        </div>
        <div className="nt-invite-actions">
          <div className="nt-invite-url" title={roomUrl}>{roomUrl}</div>
          <Button variant="outline" size="md" onClick={copyLink} className="nt-copy-action">
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <Button variant="ghost" size="md" onClick={() => setShowQR(true)} aria-label="Show QR code" className="nt-qr-action">
            <QrCode size={16} />
            QR code
          </Button>
        </div>
      </section>

      <div className="nt-room-columns">
        <div className="nt-room-main-column">
          <section className="nt-send-section" aria-labelledby="send-heading">
            <div className="nt-send-heading">
              <div>
                <span className="nt-room-eyebrow">FILE TRANSFER</span>
                <h2 id="send-heading">Send files</h2>
                <p>{isReady ? 'Your encrypted connection is ready.' : 'Add files now. They will send automatically when the recipient connects.'}</p>
              </div>
              <span className="nt-file-limit-note">Up to 10 GB per file</span>
            </div>
            <DropZone onFiles={onFiles} className="nt-dropzone-clean" />
            {fileError && <p className="text-xs text-danger mt-2" role="alert">{fileError}</p>}
            {queued.length > 0 && (
              <p className="nt-queued-note" role="status" aria-live="polite">
                {queued.length} file{queued.length === 1 ? '' : 's'} ready to send when the connection is secured.
              </p>
            )}
          </section>

          {state.transfers.length > 1 && <TransferSummary />}

          {active.length > 0 && (
            <section className="nt-transfer-list" aria-labelledby="active-heading">
              <div className="nt-list-heading"><h3 id="active-heading">In progress</h3><span>{active.length}</span></div>
              <div role="list" aria-label="Active transfers">
                {active.map((t) => (
                  <TransferItem key={t.id} transfer={t}
                    onPause={pauseTransfer} onResume={resumeTransfer} onCancel={cancelTransfer}
                    onDismiss={(id) => actions.removeTransfer(id)} />
                ))}
              </div>
            </section>
          )}

          {completed.length > 0 && (
            <section className="nt-transfer-list" aria-labelledby="completed-heading">
              <div className="nt-list-heading">
                <h3 id="completed-heading">Completed</h3>
                <div><span>{completed.length}</span><button onClick={actions.clearCompleted}>Clear</button></div>
              </div>
              <div role="list" aria-label="Completed transfers">
                {completed.map((t) => (
                  <TransferItem key={t.id} transfer={t} onDismiss={(id) => actions.removeTransfer(id)} />
                ))}
              </div>
            </section>
          )}

          {isReady && state.transfers.length === 0 && queued.length === 0 && (
            <div className="nt-ready-note" role="status">
              <FolderOpen size={16} />
              <span>Connected and ready. Choose files above to begin.</span>
            </div>
          )}

          {state.history.length > 0 && (
            <section className="nt-history-section">
              <button onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
                {showHistory ? 'Hide transfer history' : `View transfer history · ${state.history.length}`}
                <ArrowUpRight size={14} />
              </button>
              {showHistory && <div className="mt-3"><TransferHistory /></div>}
            </section>
          )}
        </div>

        <aside className="nt-room-sidebar" aria-label="Room details">
          <section className="nt-sidebar-section">
            <div className="nt-sidebar-heading">
              <div><span className="nt-room-eyebrow">LIVE ROOM</span><h2><Users size={16} /> Recipients</h2></div>
              <span className="nt-recipient-count">{peerCount} / {recipientLimit}</span>
            </div>
            {hasPeers && <p className="nt-sidebar-description">People connected to this room.</p>}
            <RecipientList peers={peerList} transfers={state.transfers} peerCount={peerCount} maxPeers={roomInfo?.maxPeers ?? 10} />
          </section>

          <SecurityPanel fingerprint={fingerprint} keyExchangeDone={keyExchangeDone} className="nt-security-panel" />
          <ConnectionDiagnostics pc={primaryPC} connectionStatus={connectionStatus} hasTurn={hasTurn} />
          <button className="nt-end-session" onClick={() => navigate('/')}>
            <ArrowLeft size={14} /> End session
          </button>
        </aside>
      </div>

      {showQR && (
        <QRPairingModal
          url={roomUrl} roomId={roomId}
          expiresAt={roomInfo?.expiresAt ?? null}
          selfDestruct={isSelfDest}
          maxPeers={roomInfo?.maxPeers ?? 10}
          onClose={() => setShowQR(false)}
        />
      )}
    </main>
  );
}
