import logo from '../assets/fleroma-logo.webp';

// Fleroma wordmark. Size it with a height class; width follows the artwork.
export default function Logo({ className = '' }) {
    return (
        <img
            src={logo}
            alt="Fleroma Candles"
            width={640}
            height={107}
            className={`w-auto max-w-none ${className}`}
        />
    );
}
