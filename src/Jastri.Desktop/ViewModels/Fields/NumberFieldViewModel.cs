using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels.Fields;

/// <summary>
/// A numeric field. Covers the integer and number kinds.
/// </summary>
public sealed class NumberFieldViewModel : FieldViewModel
{
    /// <summary>
    /// Creates a numeric field bound to one pointer.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for this field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    public NumberFieldViewModel(Document document, FieldSchema schema, string pointer)
        : base(document, schema, pointer)
    {
    }
    
    /// <summary>
    /// The number in the box, or null when the data holds no number.
    /// </summary>
    public decimal? Value
    {
        get
        {
            JsonNode? node = JsonPointer.Resolve(Document.Root, Pointer);
            if (node is JsonValue value && value.TryGetValue(out decimal number))
                return number;
            return null;
        }
        set
        {
            if (Value == value)
                return;
            Write(value);
        }
    }
    /// <summary>
    /// The smallest value the spinner allows.
    /// </summary>
    public decimal Minimum => ToDecimal(Schema.Minimum, decimal.MinValue);

    /// <summary>
    /// The largest value the spinner allows.
    /// </summary>
    public decimal Maximum => ToDecimal(Schema.Maximum, decimal.MaxValue);
    
    /// <summary>
    /// The amount one spinner click adds or removes.
    /// </summary>
    public decimal Increment
    {
        get
        {
            if (Schema.MultipleOf is { } step and > 0)
                return ToDecimal(step, 0);
            return 1m;
        }
    }
    
    /// <inheritdoc/>
    public override void RefreshValue()
    {
        RaisePropertyChanged(nameof(Value));
    }

    // ----------------PRIVATE HELPERS----------------
    
    // A schema bound is a double, so it can sit outside the decimal range.
    private static decimal ToDecimal(double? number, decimal fallback)
    {
        if (number is not { } bound)
            return fallback;
        if (bound <= (double)decimal.MinValue)
            return decimal.MinValue;
        if (bound >= (double)decimal.MaxValue)
            return decimal.MaxValue;
        return (decimal)bound;
    }
}