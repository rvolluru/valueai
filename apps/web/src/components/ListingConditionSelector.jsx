import { useId } from 'react'

const CONDITIONS = [
  ['NewWithTags', 'New with Tags'],
  ['New', 'New'],
  ['LikeNew', 'Like New'],
]

export default function ListingConditionSelector({ value, onChange }) {
  const name = useId()
  return (
    <fieldset className="listing-condition-selector">
      <legend>Your condition assessment</legend>
      <div className="listing-condition-options">
        {CONDITIONS.map(([condition, label]) => (
          <label className="listing-condition-option" key={condition}>
            <input type="radio" name={name} value={condition} checked={value === condition}
              onChange={() => onChange(condition)} required />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
