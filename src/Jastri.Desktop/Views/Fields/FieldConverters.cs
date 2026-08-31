using System.Globalization;
using Avalonia;
using Avalonia.Data.Converters;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Desktop.Views.Fields;

/// <summary>Value converters used by the field views.</summary>
internal static class FieldConverters
{
    /// <summary>Takes a list row and returns it when its editor belongs in the bar, else null.</summary>
    /// <remarks>Null content builds no view, so a row never builds the one it does not show.</remarks>
    public static readonly IValueConverter ValueRow =
        new FuncValueConverter<FieldViewModel?, FieldViewModel?>(field =>
        {
            if (field is null || field.IsContainer)
                return null;
            return field;
        });

    /// <summary>Takes a list row and returns it when it folds open, else null.</summary>
    public static readonly IValueConverter ContainerRow =
        new FuncValueConverter<FieldViewModel?, FieldViewModel?>(field =>
        {
            if (field is null || !field.IsContainer)
                return null;
            return field;
        });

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
    
    /// <summary>Takes a problem count and returns the status bar wording.</summary>
    public static readonly IValueConverter ProblemSummary =
        new FuncValueConverter<int?, string>(count =>
        {
            if (count is null || count == 0)
                return "No problems";
            if (count == 1)
                return "1 problem";
            return count.Value.ToString(CultureInfo.InvariantCulture) + " problems";
        });

    /// <summary>Takes a count and returns true when it is above zero.</summary>
    public static readonly IValueConverter HasAny =
        new FuncValueConverter<int?, bool>(count => count > 0);
    
    /// <summary>Takes a tree depth and returns the left margin for that row.</summary>
    public static readonly IValueConverter NodeIndent =
        new FuncValueConverter<int, Thickness>(depth => new Thickness(depth * 14, 0, 0, 0));
}
