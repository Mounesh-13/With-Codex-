'use client';

import { useState, useCallback, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import ReactMarkdown from 'react-markdown';
import { TaxResults } from './utils/taxCalculator';
import { ParsedForm16Data, ALLOWED_FILE_TYPES, MAX_FILE_SIZE, AdditionalSection } from './utils/documentParser';
import { TAX_CONTEXT } from './utils/taxContext';

// --- Components ---

interface InputFieldProps {
  id: string;
  label: string;
  type?: string;
  value: string | number;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
  placeholder?: string;
  highlighted?: boolean;
}

const InputField: React.FC<InputFieldProps> = ({
  id,
  label,
  type = 'text',
  value,
  onChange,
  placeholder,
  highlighted = false,
}) => (
  <div className="flex flex-col space-y-2 group">
    <label htmlFor={id} className="text-sm font-light text-[#F2E3BB] transition-colors group-hover:text-[#C0B87A]">
      {label}
    </label>
    <input
      id={id}
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className={`w-full rounded-xl bg-[#F2E3BB] border-2 px-4 py-3 text-[#005F02] font-medium 
      focus:outline-none focus:ring-0 focus:border-[#427A43] focus:shadow-[0_0_0_2px_rgba(66,122,67,0.15)] 
      transition-all duration-300 placeholder-[#427A43]/60
      ${highlighted
          ? 'border-[#427A43] ring-2 ring-[#427A43]/30'
          : 'border-[#C0B87A] hover:border-[#427A43]'
        }`}
    />
  </div>
);

// Document upload component
interface DocumentUploadProps {
  onDataExtracted: (data: ParsedForm16Data) => void;
  isUploading: boolean;
  setIsUploading: (value: boolean) => void;
}

const DocumentUpload: React.FC<DocumentUploadProps> = ({
  onDataExtracted,
  isUploading,
  setIsUploading,
}) => {
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'success' | 'error' | 'info' | null;
    message: string;
    warnings?: string[];
  }>({ type: null, message: '' });
  const [uploadElapsed, setUploadElapsed] = useState(0);

  useEffect(() => {
    if (!isUploading) {
      setUploadElapsed(0);
      return;
    }
    const id = setInterval(() => setUploadElapsed((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [isUploading]);

  const uploadProgress = Math.min(95, 14 + uploadElapsed * 7);
  const uploadStage =
    uploadElapsed < 5
      ? 'Uploading and validating document...'
      : uploadElapsed < 12
        ? 'Extracting values from Form 16...'
        : 'Finalizing extracted data...';

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      const file = acceptedFiles[0];
      if (!file) return;

      // Validate file
      if (!ALLOWED_FILE_TYPES.includes(file.type)) {
        setUploadStatus({
          type: 'error',
          message: 'Only PDF, JPG, PNG, or WebP files are allowed.',
        });
        return;
      }

      if (file.size > MAX_FILE_SIZE) {
        setUploadStatus({
          type: 'error',
          message: `File is too large. Maximum size is ${Math.round(MAX_FILE_SIZE / (1024 * 1024))}MB.`,
        });
        return;
      }

      setIsUploading(true);
      setUploadStatus({ type: 'info', message: 'Analyzing your Form 16...' });

      try {
        const formData = new FormData();
        formData.append('file', file);

        const response = await fetch('/api/parse-document', {
          method: 'POST',
          body: formData,
        });

        const result = await response.json();

        if (result.success && result.data) {
          onDataExtracted(result.data);
          setUploadStatus({
            type: 'success',
            message: `Information extracted from ${result.fileName}. Check below.`,
            warnings: Array.isArray(result.warnings) ? result.warnings : [],
          });
        } else {
          setUploadStatus({
            type: 'error',
            message: result.error || 'Could not read that file clearly.',
            warnings: [],
          });
        }
      } catch (error) {
        console.error('Upload error:', error);
        setUploadStatus({
          type: 'error',
          message: 'Network issue. Please try again.',
          warnings: [],
        });
      } finally {
        setIsUploading(false);
      }
    },
    [onDataExtracted, setIsUploading]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'image/webp': ['.webp'],
    },
    maxFiles: 1,
    disabled: isUploading,
  });

  return (
    <div className="space-y-4">
      <div
        {...getRootProps()}
        className={`relative border-3 border-dashed rounded-3xl p-8 text-center cursor-pointer transition-all duration-300 transform
          ${isDragActive
            ? 'border-[#427A43] bg-[#C0B87A]/25 scale-102'
            : isUploading
              ? 'border-[#C0B87A] bg-[#F2E3BB] cursor-wait opacity-85'
              : 'border-[#C0B87A] bg-[#F2E3BB] hover:border-[#427A43] hover:bg-[#F2E3BB] hover:-translate-y-1 hover:shadow-md'
          }`}
      >
        <input {...getInputProps()} />

        {isUploading ? (
          <div className="w-full max-w-md mx-auto flex flex-col items-center space-y-4">
            <div className="h-10 w-10 rounded-full border-4 border-[#C0B87A]/60 border-t-[#005F02] animate-spin" />
            <div className="w-full space-y-2">
              <div className="flex items-center justify-between text-xs text-[#005F02] font-medium">
                <span>{uploadStage}</span>
                <span>{uploadElapsed}s</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[#C0B87A]/50 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#427A43] to-[#005F02] transition-all duration-700"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <p className="text-xs text-[#427A43] text-center">Typical wait: 10-25 seconds</p>
            </div>
          </div>
        ) : isDragActive ? (
          <div className="flex flex-col items-center space-y-2">
            <div className="text-3xl animate-pulse">[File]</div>
            <p className="text-[#005F02] font-semibold text-lg">Drop it right here!</p>
          </div>
        ) : (
          <div className="flex flex-col items-center space-y-3">
            <div className="p-4 bg-[#F2E3BB] rounded-xl shadow-sm border-2 border-[#C0B87A] mb-2">
              <svg className="w-10 h-10 text-[#427A43]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
            </div>
            <h3 className="text-[#005F02] font-semibold text-lg">Upload Form 16</h3>
            <p className="text-[#427A43] text-sm max-w-xs">
              Drag & drop your PDF or Image to auto-fill the boring stuff!
            </p>
          </div>
        )}
      </div>

      {/* Status message */}
      {uploadStatus.type && (
        <div
          className={`px-4 py-3 rounded-2xl text-sm font-medium border-l-4 flex items-center gap-2 animate-in slide-in-from-top-2 fade-in
            ${uploadStatus.type === 'success'
              ? 'bg-[#F2E3BB] text-[#005F02] border-[#427A43]'
              : uploadStatus.type === 'error'
                ? 'bg-[#C0B87A]/35 text-[#005F02] border-[#005F02]'
                : 'bg-[#F2E3BB] text-[#005F02] border-[#C0B87A]'
            }`}
        >
          <span>{uploadStatus.type === 'success' ? 'Status' : uploadStatus.type === 'error' ? 'Alert' : 'Processing'}</span>
          <div>
            <div>{uploadStatus.message}</div>
            {Array.isArray(uploadStatus.warnings) && uploadStatus.warnings.length > 0 && (
              <ul className="list-disc pl-5 mt-2 space-y-1">
                {uploadStatus.warnings.map((w, idx) => (
                  <li key={`${w}-${idx}`}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default function Page() {
  // Form states
  const [age, setAge] = useState<'below60' | '60to80' | 'above80'>('below60');
  const [grossSalary, setGrossSalary] = useState('');
  const [deduction80c, setDeduction80c] = useState('');
  const [deduction80d, setDeduction80d] = useState('');
  const [npsContribution, setNpsContribution] = useState('');
  const [homeLoanInterest, setHomeLoanInterest] = useState('');
  const [deduction80tta, setDeduction80tta] = useState('');
  const [basicSalary, setBasicSalary] = useState('');
  const [hraReceived, setHraReceived] = useState('');
  const [rentPaid, setRentPaid] = useState('');
  const [livesInMetro, setLivesInMetro] = useState(false);

  const [results, setResults] = useState<TaxResults | null>(null);
  const [advice, setAdvice] = useState<string | null>(null);
  const [apiWarnings, setApiWarnings] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [adviceElapsed, setAdviceElapsed] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  // Track which fields were auto-filled (for visual highlighting)
  const [autoFilledFields, setAutoFilledFields] = useState<Set<string>>(new Set());
  const [additionalSections, setAdditionalSections] = useState<AdditionalSection[]>([]);

  useEffect(() => {
    if (!loading) {
      setAdviceElapsed(0);
      return;
    }
    const id = setInterval(() => setAdviceElapsed((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [loading]);

  const adviceProgress = Math.min(92, 10 + adviceElapsed * 8);
  const adviceStage =
    adviceElapsed < 4
      ? 'Comparing old and new regime...'
      : adviceElapsed < 10
        ? 'Generating personalized advice...'
        : 'Finalizing response...';

  // Handle extracted data from Form 16
  const handleDataExtracted = (data: ParsedForm16Data) => {
    const newAutoFilled = new Set<string>();

    const setField = (val: number | null, setter: (v: string) => void, name: string) => {
      if (val !== null) {
        setter(val.toString());
        newAutoFilled.add(name);
      }
    }

    setField(data.grossSalary, setGrossSalary, 'grossSalary');
    setField(data.basicSalary, setBasicSalary, 'basicSalary');
    setField(data.hraReceived, setHraReceived, 'hraReceived');
    setField(data.rentPaid, setRentPaid, 'rentPaid');
    setField(data.deduction80c, setDeduction80c, 'deduction80c');
    setField(data.deduction80d, setDeduction80d, 'deduction80d');
    setField(data.npsContribution, setNpsContribution, 'npsContribution');
    setField(data.homeLoanInterest, setHomeLoanInterest, 'homeLoanInterest');
    setField(data.deduction80tta, setDeduction80tta, 'deduction80tta');
    setAdditionalSections(data.additionalSections ?? []);

    setAutoFilledFields(newAutoFilled);

    // Clear highlighting after 3 seconds
    setTimeout(() => {
      setAutoFilledFields(new Set());
    }, 3000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAdvice(null);
    setResults(null);
    setApiWarnings([]);
    setSubmitError(null);

    const inputs = {
      age,
      grossSalary: Number(grossSalary) || 0,
      deduction80c: Number(deduction80c) || 0,
      deduction80d: Number(deduction80d) || 0,
      npsContribution: Number(npsContribution) || 0,
      homeLoanInterest: Number(homeLoanInterest) || 0,
      deduction80tta: Number(deduction80tta) || 0,
      basicSalary: Number(basicSalary) || 0,
      hraReceived: Number(hraReceived) || 0,
      rentPaid: Number(rentPaid) || 0,
      livesInMetro,
    };

    try {
      const res = await fetch('/api/advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputs, extraForm16Sections: additionalSections }),
      });
      const data = await res.json();
      if (data.success) {
        setResults(data.results);
        setAdvice(data.advice);
        setApiWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      } else {
        setSubmitError(data.error || 'Failed to generate advice.');
      }
    } catch (err) {
      console.error('Error fetching advice', err);
      setSubmitError('Network issue while generating advice. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="premium-ui min-h-screen bg-[#005F02] text-[#F2E3BB] p-4 sm:p-8 md:p-10 font-sans selection:bg-[#427A43] selection:text-[#F2E3BB]">
      <div className="relative w-full max-w-6xl mx-auto space-y-10 md:space-y-12">

        {/* Header */}
        <header className="text-center space-y-5 py-8 md:py-10">
          <div className="inline-block px-3 py-1 rounded-full bg-[#427A43] border border-[#C0B87A] text-xs font-light tracking-wide text-[#F2E3BB] uppercase mb-2">
            {TAX_CONTEXT.label}
          </div>
          <h1 className="text-5xl md:text-7xl font-black text-[#F2E3BB] tracking-tight leading-[0.98]">
            Tax Intelligence Engine
          </h1>
          <p className="text-[#C0B87A] text-[15px] md:text-base leading-relaxed max-w-xl mx-auto">
            Upload your Form 16 or enter details manually to compare tax regimes and get concise guidance.
          </p>
        </header>

        <div className="space-y-8 md:space-y-10">
          {/* Top Block: Upload */}
          <div className="bg-[#427A43] rounded-2xl shadow-sm border border-[#C0B87A] p-6 sm:p-8 md:p-10 space-y-2">
              <h2 className="text-lg font-light text-[#F2E3BB] mb-6">
                Quick Start
              </h2>
              <DocumentUpload
                onDataExtracted={handleDataExtracted}
                isUploading={isUploading}
                setIsUploading={setIsUploading}
              />
              <div className="mt-8 pt-5 border-t border-[#C0B87A]">
                <p className="text-xs text-[#F2E3BB] leading-relaxed text-center max-w-xl mx-auto">
                  <strong>Privacy Note:</strong> Files are processed in memory and sent to Gemini API for analysis.
                  This app does not store uploaded files in a database.
                </p>
              </div>
          </div>

          {/* Bottom Block: Manual Entry + Advice */}
          <div className="space-y-8 md:space-y-10">

            {/* Manual Form */}
            <form
              onSubmit={handleSubmit}
              className="bg-[#427A43] rounded-2xl shadow-sm border border-[#C0B87A] p-6 sm:p-8 md:p-10 space-y-9 relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-[#C0B87A]"></div>

              <div className="space-y-7">
                <h2 className="text-lg font-light text-[#F2E3BB]">
                  Input Details
                </h2>

                {/* Basic Info */}
                <div className="space-y-3">
                  <label className="text-sm font-light text-[#F2E3BB] block">Age Group</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { val: 'below60', label: 'Below 60', emoji: 'Individual' },
                      { val: '60to80', label: '60 - 80', emoji: 'Senior' },
                      { val: 'above80', label: '80+', emoji: 'Super Senior' }
                    ].map((opt) => (
                      <label key={opt.val} className="cursor-pointer relative">
                        <input
                          type="radio"
                          name="age"
                          value={opt.val}
                          checked={age === opt.val}
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAge(e.target.value as 'below60' | '60to80' | 'above80')}
                          className="peer sr-only"
                        />
                        <div className="rounded-xl border-2 border-[#C0B87A] bg-[#F2E3BB] p-3 text-center transition-all peer-checked:border-[#005F02] peer-checked:bg-[#005F02] peer-checked:text-[#F2E3BB] font-semibold text-sm hover:bg-[#C0B87A]/30 hover:shadow-sm text-[#005F02]">
                          <div className="text-2xl mb-1">{opt.emoji}</div>
                          {opt.label}
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Income */}
                <div className="p-5 bg-[#005F02]/20 rounded-xl border border-[#C0B87A] space-y-4">
                  <h3 className="font-light text-[#C0B87A] text-sm uppercase tracking-wide">Income</h3>
                  <InputField id="grossSalary" label="Gross Annual Salary (₹)" type="number" value={grossSalary} onChange={(e) => setGrossSalary(e.target.value)} placeholder="0" highlighted={autoFilledFields.has('grossSalary')} />
                  <p className="text-xs text-[#F2E3BB]">Standard deduction of ₹50,000 is applied.</p>
                </div>

                {/* Deductions */}
                <div className="p-5 bg-[#005F02]/20 rounded-xl border border-[#C0B87A] space-y-4">
                  <h3 className="font-light text-[#C0B87A] text-sm uppercase tracking-wide">Deductions</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <InputField id="deduction80c" label="Sec 80C (LIC, PPF...)" type="number" value={deduction80c} onChange={(e) => setDeduction80c(e.target.value)} placeholder="Max 1.5L" highlighted={autoFilledFields.has('deduction80c')} />
                    <InputField id="deduction80d" label="Sec 80D (Health Ins.)" type="number" value={deduction80d} onChange={(e) => setDeduction80d(e.target.value)} placeholder="0" highlighted={autoFilledFields.has('deduction80d')} />
                    <InputField id="npsContribution" label="NPS (80CCD 1B)" type="number" value={npsContribution} onChange={(e) => setNpsContribution(e.target.value)} placeholder="Max 50k" highlighted={autoFilledFields.has('npsContribution')} />
                    <InputField id="homeLoanInterest" label="Home Loan Int. (24b)" type="number" value={homeLoanInterest} onChange={(e) => setHomeLoanInterest(e.target.value)} placeholder="Max 2L" highlighted={autoFilledFields.has('homeLoanInterest')} />
                  </div>
                </div>

                {/* HRA */}
                <div className="p-5 bg-[#005F02]/20 rounded-xl border border-[#C0B87A] space-y-4">
                  <h3 className="font-light text-[#C0B87A] text-sm uppercase tracking-wide">House Rent</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <InputField id="basicSalary" label="Basic Salary (Yearly)" type="number" value={basicSalary} onChange={(e) => setBasicSalary(e.target.value)} placeholder="0" highlighted={autoFilledFields.has('basicSalary')} />
                    <InputField id="hraReceived" label="HRA Received" type="number" value={hraReceived} onChange={(e) => setHraReceived(e.target.value)} placeholder="0" highlighted={autoFilledFields.has('hraReceived')} />
                    <InputField id="rentPaid" label="Rent Paid" type="number" value={rentPaid} onChange={(e) => setRentPaid(e.target.value)} placeholder="0" highlighted={autoFilledFields.has('rentPaid')} />

                    <div className="flex items-end pb-3">
                      <label className="flex items-center space-x-3 cursor-pointer group">
                        <div className="relative">
                          <input type="checkbox" checked={livesInMetro} onChange={(e) => setLivesInMetro(e.target.checked)} className="sr-only peer" />
                          <div className="w-12 h-7 bg-[#C0B87A] peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#427A43] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-[#F2E3BB] after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[#F2E3BB] after:border-[#427A43] after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-[#005F02]"></div>
                        </div>
                        <span className="text-sm font-light text-[#F2E3BB] group-hover:text-[#C0B87A] transition-colors">Metro City? (Delhi/Mum/Kol/Chn)</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4">
                <button
                  type="submit"
                  disabled={loading || isUploading}
                  className="w-full flex items-center justify-center bg-[#C0B87A] hover:bg-[#F2E3BB] text-[#005F02] font-semibold text-[15px] py-3.5 px-6 rounded-xl transition-colors disabled:opacity-70"
                >
                  <span>{loading ? 'Calculating...' : 'Calculate Tax'}</span>
                </button>
                {loading && (
                  <div className="mt-4 rounded-xl border border-[#C0B87A] bg-[#005F02]/30 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs text-[#F2E3BB]">
                      <span>{adviceStage}</span>
                      <span>{adviceElapsed}s</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#C0B87A]/35 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#427A43] to-[#C0B87A] transition-all duration-700"
                        style={{ width: `${adviceProgress}%` }}
                      />
                    </div>
                    <p className="text-xs text-[#F2E3BB]/90 text-center">Typical wait: 8-20 seconds</p>
                  </div>
                )}
              </div>
            </form>

            {/* Results Section */}
            {(results || advice || submitError || apiWarnings.length > 0) && (
              <div id="results" className="space-y-6 animate-in slide-in-from-bottom-10 fade-in duration-500">
                {submitError && (
                  <div className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {submitError}
                  </div>
                )}

                {apiWarnings.length > 0 && (
                  <div className="rounded-2xl border border-[#C0B87A] bg-[#427A43] px-4 py-3 text-sm text-[#F2E3BB]">
                    <p className="font-semibold mb-1 text-[#F2E3BB]">Please review:</p>
                    <ul className="list-disc pl-5 space-y-1">
                      {apiWarnings.map((w, idx) => (
                        <li key={`${w}-${idx}`}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {results && (
                  <div className="bg-[#427A43] rounded-2xl shadow-sm border border-[#C0B87A] p-7 sm:p-8 md:p-10 overflow-hidden relative">
                    <h2 className="text-xl font-light text-[#F2E3BB] mb-6">Tax Comparison</h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-7">
                      <div className={`p-5 rounded-xl border transition-all ${results.recommendedRegime === 'old' ? 'bg-[#005F02] border-[#C0B87A] shadow-sm' : results.recommendedRegime === 'either' ? 'bg-[#427A43] border-[#C0B87A] shadow-sm' : 'bg-[#427A43] border-[#C0B87A]'}`}>
                        <div className="text-xs uppercase font-semibold text-[#C0B87A] mb-1">Old Regime</div>
                        <div className="text-2xl font-semibold text-[#F2E3BB]">₹{results.oldRegimeTax.toLocaleString()}</div>
                        {results.recommendedRegime === 'old' && <div className="mt-2 inline-block px-2 py-1 bg-[#C0B87A] text-[#005F02] text-xs font-medium rounded">Recommended</div>}
                      </div>
                      <div className={`p-5 rounded-xl border transition-all ${results.recommendedRegime === 'new' ? 'bg-[#005F02] border-[#C0B87A] shadow-sm' : results.recommendedRegime === 'either' ? 'bg-[#427A43] border-[#C0B87A] shadow-sm' : 'bg-[#427A43] border-[#C0B87A]'}`}>
                        <div className="text-xs uppercase font-semibold text-[#C0B87A] mb-1">New Regime</div>
                        <div className="text-2xl font-semibold text-[#F2E3BB]">₹{results.newRegimeTax.toLocaleString()}</div>
                        {results.recommendedRegime === 'new' && <div className="mt-2 inline-block px-2 py-1 bg-[#C0B87A] text-[#005F02] text-xs font-medium rounded">Recommended</div>}
                      </div>
                    </div>
                    <div className="bg-[#005F02] text-[#F2E3BB] p-4 rounded-xl text-center">
                      {results.recommendedRegime === 'either' ? (
                        <p className="text-lg">
                          Both regimes give the same tax for these inputs.
                        </p>
                      ) : (
                        <p className="text-lg">
                          You save <span className="font-semibold text-[#F2E3BB]">₹{results.savings.toLocaleString()}</span> by choosing the
                          <strong className="uppercase ml-1 text-[#F2E3BB]">{results.recommendedRegime} Regime</strong>.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {advice && (
                  <div className="bg-[#427A43] rounded-2xl shadow-sm border border-[#C0B87A] p-7 sm:p-8 md:p-10 relative">
                    <h2 className="text-xl font-light text-[#F2E3BB] mb-6">Advisory Notes</h2>
                    {additionalSections.length > 0 && (
                      <div className="mb-4 rounded-xl border border-[#C0B87A] bg-[#005F02]/25 px-4 py-3 text-sm text-[#F2E3BB]">
                        Extra Form 16 sections were detected. They are included in the AI advice below, but not shown in separate calculator fields above.
                      </div>
                    )}
                    <div className="prose prose-stone prose-base max-w-none text-[#F2E3BB] leading-relaxed">
                      <ReactMarkdown
                        components={{
                          h3: (props) => <h3 className="text-lg font-semibold text-[#F2E3BB] mt-6 mb-2" {...props} />,
                          ul: (props) => <ul className="space-y-3 mb-6" {...props} />,
                          li: (props) => <li className="bg-[#005F02]/25 p-3 rounded-lg border border-[#C0B87A] text-sm" {...props} />,
                          p: (props) => <p className="leading-relaxed mb-4 text-[#F2E3BB]" {...props} />,
                          strong: (props) => <strong className="font-semibold text-[#F2E3BB]" {...props} />,
                        }}
                      >
                        {advice}
                      </ReactMarkdown>
                    </div>
                  </div>
                )}
              </div>
            )}
        </div>
        </div>
      </div>
    </div>
  );
}

