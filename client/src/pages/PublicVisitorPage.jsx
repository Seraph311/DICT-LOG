import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import VisitorForm from '../components/VisitorForm.jsx';
import { api } from '../api.js';

export default function PublicVisitorPage({ onCheckoutReady }) {
  const [action, setAction] = useState('time-in');
  const [notice, setNotice] = useState('');
  const [name, setName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [startingCheckout, setStartingCheckout] = useState(false);
  const navigate = useNavigate();

  async function startCheckout(event) {
    event.preventDefault();
    setCheckoutError('');
    setStartingCheckout(true);
    try {
      const { token } = await api('/api/visitors/checkout/start', {
        method: 'POST',
        body: { name, contact_number: contactNumber },
      });
      onCheckoutReady(token);
      navigate('/checkout/survey');
    } catch (error) {
      setCheckoutError(error.message);
    } finally {
      setStartingCheckout(false);
    }
  }

  return (
    <Layout>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Welcome</p>
          <h1>Visitor log</h1>
          <p className="muted">Please share the details below to help us keep an accurate office log.</p>
        </div>
      </div>

      <div className="visitor-action-switch" aria-label="Visitor actions">
        <button
          type="button"
          className={`visitor-action-option ${action === 'time-in' ? 'is-selected' : ''}`}
          aria-pressed={action === 'time-in'}
          onClick={() => setAction('time-in')}
        >
          Time In (log my visit)
        </button>
        <button
          type="button"
          className={`visitor-action-option ${action === 'time-out' ? 'is-selected' : ''}`}
          aria-pressed={action === 'time-out'}
          onClick={() => setAction('time-out')}
        >
          Time Out (leaving)
        </button>
      </div>

      {notice && (
        <>
          <div className="alert alert-success" role="status">
            {notice}
          </div>
          <Link to="/survey" className="btn btn-primary">
            Answer our short client satisfaction survey
          </Link>
        </>
      )}

      {action === 'time-in' ? (
        <section className="card narrow-card">
          <h2>Time In (log my visit)</h2>
          <VisitorForm
            public
            onSaved={() => setNotice('Thank you. Your visit has been recorded.')}
          />
        </section>
      ) : (
        <section className="card narrow-card">
          <h2>Time Out (leaving)</h2>
          <p className="muted checkout-guidance">
            Find your open visit, then complete the confidential CSM survey to record your time out.
          </p>
          {checkoutError && <div className="alert alert-error" role="alert">{checkoutError}</div>}
          <form className="visitor-form" onSubmit={startCheckout}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="checkout-name">Name</label>
                <input
                  id="checkout-name"
                  type="text"
                  autoComplete="name"
                  maxLength={120}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="checkout-contact">Contact number</label>
                <input
                  id="checkout-contact"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={13}
                  placeholder="09XXXXXXXXX or +639XXXXXXXXX"
                  value={contactNumber}
                  onChange={(event) => setContactNumber(event.target.value)}
                  required
                />
              </div>
            </div>
            <div className="form-actions">
              <p className="hint">The name and contact number must match your open visit.</p>
              <button type="submit" className="btn btn-primary" disabled={startingCheckout}>
                {startingCheckout ? 'Finding visit…' : 'Continue to survey'}
              </button>
            </div>
          </form>
        </section>
      )}
    </Layout>
  );
}
