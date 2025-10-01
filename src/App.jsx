import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import 'bootstrap/dist/css/bootstrap.min.css';
import './App.css';
import './index.css';
import Swal from 'sweetalert2';
import { BASE_URL, TIMEOUT } from '../config';

//const base_URL = import.meta.env.VITE_API_BASE_URL;
//const timeout = import.meta.env.VITE_TIMEOUT ? parseInt(import.meta.env.VITE_TIMEOUT, 10) : 300000;

// Axios instance
const api = axios.create({
  baseURL: BASE_URL,
  timeout: TIMEOUT,
  headers: { 'Content-Type': 'application/json' },
});

// API calls
const processSheet = async (sheetData) => {
  const response = await api.post('/RFP_BI/process', {
    sheetUrl: sheetData.sheetUrl,
    sheetName: sheetData.sheetName,
    context: sheetData.context,
    questionColumn: sheetData.questionColumn,
    answerColumn: sheetData.answerColumn,
    startRow: parseInt(sheetData.startRow, 10),
    endRow: parseInt(sheetData.endRow, 10),
  });
  return response.data;
};

const fetchSheetNames = async (sheetUrl) => {
  const response = await api.get('/RFP_BI/getSheetNames', {
    params: { sheetUrl: sheetUrl }
  });
  return response.data;
};

function App() {
  const [formData, setFormData] = useState({
    sheetUrl: '',
    sheetName: '',
    context: '',
    questionColumn: '',
    answerColumn: '',
    startRow: '',
    endRow: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [restarting, setRestarting] = useState(false);
  const [sheetNames, setSheetNames] = useState([]);
  const [loadingSheetNames, setLoadingSheetNames] = useState(false);

  const [showInfoPanel, setShowInfoPanel] = useState(false);

  const submittedRef = useRef(false);
  const pollIntervalRef = useRef(null);
  const currentSheetUrlRef = useRef('');

  // Handle form input changes
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  // Handle sheet URL change and fetch sheet names
  const handleSheetUrlChange = async (e) => {
    const { value } = e.target;
    setFormData(prev => ({ ...prev, sheetUrl: value, sheetName: '' }));
    setSheetNames([]);
    setError(null);

    if (value && value.includes('docs.google.com/spreadsheets')) {
      setLoadingSheetNames(true);
      try {
        const response = await fetchSheetNames(value);
        if (response.success && response.sheets) {
          setSheetNames(response.sheets);
          if (response.sheets.length > 0) {
            setFormData(prev => ({ ...prev, sheetName: response.sheets[0].title }));
          }
        } else {
          setError(response.message || 'Failed to fetch sheet names');
        }
      } catch (err) {
        const errorMessage = err.response?.data?.message || 'Failed to fetch sheet names';
        setError(errorMessage);
      } finally {
        setLoadingSheetNames(false);
      }
    }
  };

  // Poll for completion
  const startPolling = (sheetUrl) => {
    currentSheetUrlRef.current = sheetUrl;
    setStatusMessage('Sheet is being processed... Please wait.');

    pollIntervalRef.current = setInterval(async () => {
      try {
        const data = await processSheet(formData);

        if (!data?.skipped) {
          stopPolling();

          if (data.success) {
            setStatusMessage('');
            const detailsText = [];
            if (data.count !== undefined) {
              detailsText.push(`<div class="swal-detail-item"><span class="swal-detail-number">Newly filled : ${data.count}</span></div>`);
            }
            if (data.alreadyProcessedCount !== undefined) {
              detailsText.push(`<div class="swal-detail-item"><span class="swal-detail-number">Already filled answers : ${data.alreadyProcessedCount}</span></div>`);
            }
            if (data.skippedCount !== undefined) {
              detailsText.push(`<div class="swal-detail-item"><span class="swal-detail-number">Skipped : ${data.skippedCount}</span></div>`);
            }

            Swal.fire({
            icon: "success",
            title: "Service Successful!",
            html: `
              <div class="swal-processing-summary">
                <h5 class="swal-summary-title">Summary</h5>
                ${data.count !== undefined ? `<div class="swal-detail-item"><span class="swal-detail-number">Newly filled:</span> ${data.count}</div>` : ''}
                ${data.alreadyProcessedCount !== undefined ? `<div class="swal-detail-item"><span class="swal-detail-number">Already filled answers:</span> ${data.alreadyProcessedCount}</div>` : ''}
                ${data.skippedCount !== undefined ? `<div class="swal-detail-item"><span class="swal-detail-number">Skipped:</span> ${data.skippedCount}</div>` : ''}
              </div>
            `,
            confirmButtonColor: "#3085d6",
          });
          } else {
            throw new Error(data.message || "Processing failed");
          }

          submittedRef.current = false;
          setLoading(false);
        }
      } catch (err) {
        stopPolling();
        setError(err.response?.data?.message || err.message || "An error occurred");
        setStatusMessage('');
        submittedRef.current = false;
        setLoading(false);
      }
    }, 20000);
  };

  const stopPolling = () => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    setStatusMessage('');
  };

  // Handle form submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittedRef.current) return;

    submittedRef.current = true;
    setLoading(true);
    setError(null);
    setStatusMessage('');

    let data = null;

    try {
      data = await processSheet(formData);

      if (data?.skipped) {
        startPolling(formData.sheetUrl);
        return;
      }

      if (data && data.success) {
        const detailsText = [];
        if (data.alreadyProcessedCount !== undefined) {
          detailsText.push(`<div>Already filled answers: ${data.alreadyProcessedCount}</div>`);
        }
        if (data.count !== undefined) {
          detailsText.push(`<div>Newly filled: ${data.count}</div>`);
        }
        if (data.skippedCount !== undefined) {
          detailsText.push(`<div>Skipped: ${data.skippedCount}</div>`);
        }

        Swal.fire({
          icon: "success",
          title: "Your Google Sheet has been updated successfully!",
          html: detailsText.join('') || "Your Google Sheet has been updated successfully.",
          confirmButtonColor: "#3085d6",
        });
      } else {
        throw new Error((data && data.message) || "Processing failed");
      }
    } catch (err) {
      const backendErrorMessage =
        err.response?.data?.message || err.message || "An unknown error occurred.";

      if (
        backendErrorMessage.includes("INVALID_ARGUMENT") ||
        backendErrorMessage.includes("Unable to parse range")
      ) {
        setError("Processing Failed. Please check that the Sheet Details are correct.");
      } else {
        setError(backendErrorMessage);
      }

      submittedRef.current = false;
      setLoading(false);
    } finally {
      if (!(data?.skipped)) {
        submittedRef.current = false;
        setLoading(false);
      }
    }
  };

  // Restart handler
  const handleRestart = async () => {
    setRestarting(true);
    try {
      const response = await api.post('/RFP_BI/restart');
      Swal.fire({
        icon: "success",
        title: "Service Restarted!",
        text: response.data.message,
      });
    } catch (err) {
      const errorMessage = err.response?.data?.message || "Failed to restart the service.";
      Swal.fire({
        icon: "error",
        title: "Restart Failed",
        text: errorMessage,
      });
    } finally {
      setRestarting(false);
    }
  };

  // Cleanup
  useEffect(() => {
    return () => {
      stopPolling();
    };
  }, []);


  return (
    <div className="container py-4">
      <div className="row justify-content-center">
        <div className="col-md-6 col-lg-5">
          {/* Floating Info Toggle Button */}
          <div className="floating-info-toggle">
            <button
              className="btn btn-info btn-sm shadow-sm"
              onClick={() => setShowInfoPanel(!showInfoPanel)}
              type="button"
            >
              {showInfoPanel ? '✕':'?'}
            </button>
          </div>

          {/* Expandable Info Panel */}
          <div className={`info-panel ${showInfoPanel ? 'show' : ''}`}>
            <div className="card shadow-sm border-info">
              <div className="card-header bg-info text-white d-flex justify-content-between align-items-center">
                <h6 className="mb-0">Information & Guidelines</h6>
                <button
                  className="btn btn-sm btn-outline-light"
                  onClick={() => setShowInfoPanel(false)}
                  type="button"
                >
                  ✕
                </button>
              </div>
              <div className="card-body p-3">
                <div className="row">
                  <div className="col-md-6 mb-3">
                    <div className="info-card">
                      <div className="d-flex align-items-start">
                        <div className="info-icon bg-primary me-3">📋</div>
                        <div>
                          <h6 className="fw-bold mb-2">Requirements</h6>
                          <ul className="small mb-0">
                            <li>Share your Google Sheet with <strong>tharushika@wso2.com</strong> (edit access)</li>
                            <li>Ensure questions are in the specified column</li>
                            <li>Answer column can be empty or have existing content</li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  <div className="col-md-6 mb-3">
                    <div className="info-card">
                      <div className="d-flex align-items-start">
                        <div className="info-icon bg-success me-3">⚙️</div>
                        <div>
                          <h6 className="fw-bold mb-2">How it Works</h6>
                          <ul className="small mb-0">
                            <li><strong>New answers:</strong> Empty cells get AI responses</li>
                            <li><strong>Existing answers:</strong> Preserved (no overwriting)</li>
                            <li><strong>Empty questions:</strong> Automatically skipped</li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="card shadow-sm p-4">
            <h3 className="text-center mb-3"> RFP Response Generation Tool</h3>
            <p className="text-muted small text-center">
              Make sure your Google Sheet is shared with <b>tharushika@wso2.com</b> (edit access).
            </p>
            <hr></hr>
            <form onSubmit={handleSubmit}>
              <div className="mb-3">
                <label className="form-label">Sheet URL</label>
                <input
                  type="text"
                  name="sheetUrl"
                  value={formData.sheetUrl}
                  onChange={handleSheetUrlChange}
                  className="form-control"
                  placeholder="sheets url"
                  required
                />
                {loadingSheetNames && (
                  <div className="text-muted small mt-1">
                    <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                    Loading sheet names...
                  </div>
                )}
              </div>

              <div className="mb-3">
                <label className="form-label">Sheet Name</label>
                {sheetNames.length > 0 ? (
                  <select
                    name="sheetName"
                    value={formData.sheetName}
                    onChange={handleChange}
                    className="form-select"
                    required
                  >
                    <option value="">Select a sheet</option>
                    {sheetNames.map((sheet) => (
                      <option key={sheet.sheetId} value={sheet.title}>
                        {sheet.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    name="sheetName"
                    value={formData.sheetName}
                    onChange={handleChange}
                    className="form-control"
                    placeholder="Sheet1"
                    disabled={loadingSheetNames}
                  />
                )}
              </div>

              <div className="mb-3">
                <label className="form-label">Context</label>
                <input
                  type="text"
                  name="context"
                  value={formData.context}
                  onChange={handleChange}
                  className="form-control"
                  placeholder="EX : WSO2 APIM point of view"
                />
              </div>
              <div className="row">
                <div className="col-6 mb-3">
                  <label htmlFor="questionColumnSelect" className="form-label">Question Column</label>
                  <select
                    name="questionColumn"
                    id="questionColumnSelect"
                    value={formData.questionColumn}
                    onChange={handleChange}
                    className="form-select"
                    required
                  >
                    <option value="" disabled>Select a letter</option>
                    {Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)).map(letter => (
                      <option key={letter} value={letter}>
                        {letter}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6 mb-3">
                  <label htmlFor="answerColumnSelect" className="form-label">Answer Column</label>
                  <select
                    name="answerColumn"
                    id="answerColumnSelect"
                    value={formData.answerColumn}
                    onChange={handleChange}
                    className="form-select"
                    required
                  >
                    <option value="" disabled>Select a letter</option>
                    {Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)).map(letter => (
                      <option key={letter} value={letter}>
                      {letter}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="row">
                <div className="col-6 mb-3">
                  <label className="form-label">Start Row</label>
                  <input
                    type="number"
                    name="startRow"
                    value={formData.startRow}
                    onChange={handleChange}
                    className="form-control"
                    required
                    min={1}
                  />
                </div>
                <div className="col-6 mb-3">
                  <label className="form-label">End Row</label>
                  <input
                    type="number"
                    name="endRow"
                    value={formData.endRow}
                    onChange={handleChange}
                    className="form-control"
                    required
                    min={1}
                  />
                </div>
              </div>
              <br></br>
              <div className="d-grid">
                <button type="submit" className="submit-button" disabled={loading || loadingSheetNames}>
                  {loading ? 'Processing...' : ' Generate Responses'}
                </button>
              </div>
              <div className="text-center mt-3">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleRestart}
                  disabled={loading || restarting || loadingSheetNames}
                >
                  {restarting ? 'Restarting...' : 'Restart Service'}
                </button>
              </div>
            </form>

            {statusMessage && (
              <div className="alert alert-info mt-3" role="alert">
                {statusMessage}
              </div>
            )}

            {error && (
              <div className="alert alert-danger mt-3" role="alert">
                {error}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;