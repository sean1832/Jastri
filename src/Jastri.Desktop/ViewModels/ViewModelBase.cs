using System.ComponentModel;
using System.Runtime.CompilerServices;

namespace Jastri.Desktop.ViewModels;

/// <summary>
/// Base for every view model. Holds no Avalonia type, so a test can construct one.
/// </summary>
public abstract class ViewModelBase: INotifyPropertyChanged
{
    /// <inheritdoc/>
    public event PropertyChangedEventHandler? PropertyChanged;
    
    /// <summary>
    /// Tells the view that a property changed.
    /// </summary>
    /// <param name="propertyName">The property name. Filled in by the compiler.</param>
    protected void RaisePropertyChanged([CallerMemberName] string? propertyName = null)
    {
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));
    }
}