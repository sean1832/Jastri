using Avalonia.Data.Converters;

namespace Jastri.Desktop.Views.Fields;

/// <summary>Value converters used by the field views.</summary>
internal static class FieldConverters
{
    /// <summary>Takes a JSON Pointer and returns its last segment, the row index.</summary>
    public static readonly IValueConverter PointerIndex =
        new FuncValueConverter<string?, string>(pointer =>
        {
            if (pointer is null)
                return "";
            int cut = pointer.LastIndexOf('/');
            if (cut < 0)
                return pointer;
            return pointer[(cut + 1)..];
        });
    
    /// <summary>Takes a JSON Pointer and returns it as text, a slash for the whole document.</summary>
    public static readonly IValueConverter PointerLabel =
        new FuncValueConverter<string?, string>(pointer =>
        {
            if (string.IsNullOrEmpty(pointer))
                return "/";
            return pointer;
        });
}
