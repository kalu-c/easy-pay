"use client";

import { useState } from "react";
import {
	Check,
	ChevronDown,
	RotateCcw,
	ReceiptText,
	Smartphone,
	ArrowRight,
	KeyRound,
} from "lucide-react";

export default function Checkout() {
	const [method, setMethod] = useState("Telebirr");
	const [stage, setStage] = useState<"start" | "approve" | "done">("start");
	const [otp, setOtp] = useState("");
	const isOtp = method === "Amole";
	function reset() {
		setStage("start");
		setOtp("");
	}
	return (
		<div className="stage" id="playground">
			<div className="stage-label">
				<span className="signal" />
				Checkout playground
			</div>
			<div className="receipt">
				<div className="receipt-heading">
					<span className="shop-icon">
						<ReceiptText size={21} />
					</span>
					<span>
						Abeba Coffee<small>Sample order</small>
					</span>
					<span className="receipt-tag">Demo</span>
				</div>
				<div className="receipt-total">
					<span>Order total</span>
					<strong>
						250<span>.00</span>
						<small>ETB</small>
					</strong>
				</div>
				{stage === "start" ? (
					<>
						<label htmlFor="wallet">Payment method</label>
						<div className="wallet">
							<Smartphone size={17} />
							<select
								id="wallet"
								value={method}
								onChange={(e) => setMethod(e.target.value)}
							>
								{["Telebirr", "M-Pesa", "CBE Birr", "Amole"].map((m) => (
									<option key={m}>{m}</option>
								))}
							</select>
							<ChevronDown size={15} />
						</div>
						<button className="pay-button" onClick={() => setStage("approve")}>
							Try payment <ArrowRight size={15} />
						</button>
					</>
				) : stage === "approve" ? (
					<form
						onSubmit={(e) => {
							e.preventDefault();
							setStage("done");
						}}
					>
						<div className="demo-status">
							{isOtp ? <KeyRound size={16} /> : <Smartphone size={16} />}{" "}
							{isOtp ? "Enter demo OTP 1234" : `Awaiting ${method} approval`}
						</div>
						{isOtp && (
							<input
								aria-label="Demo OTP"
								className="otp"
								value={otp}
								pattern="1234"
								inputMode="numeric"
								placeholder="1234"
								required
								onChange={(e) => setOtp(e.target.value)}
							/>
						)}
						<button className="pay-button" type="submit">
							{isOtp ? "Verify demo OTP" : "Simulate approval"}
							<ArrowRight size={15} />
						</button>
					</form>
				) : (
					<>
						<div className="demo-status">
							<Check size={16} />
							Demo payment verified
						</div>
						<button className="pay-button" onClick={reset}>
							Try again <RotateCcw size={14} />
						</button>
					</>
				)}
			</div>
			<span className="stage-note">Local simulation · No funds move</span>
		</div>
	);
}
