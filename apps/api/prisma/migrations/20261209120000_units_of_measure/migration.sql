BEGIN TRY
BEGIN TRAN;

CREATE TABLE [dbo].[UnitsOfMeasure] (
    [UnitId] BIGINT NOT NULL IDENTITY(1,1),
    [BusinessId] BIGINT NOT NULL,
    [Code] NVARCHAR(20) NOT NULL,
    [Name] NVARCHAR(50) NOT NULL,
    [DecimalPlaces] TINYINT NOT NULL CONSTRAINT [UnitsOfMeasure_DecimalPlaces_df] DEFAULT 0,
    [IsActive] BIT NOT NULL CONSTRAINT [UnitsOfMeasure_IsActive_df] DEFAULT 1,
    CONSTRAINT [UnitsOfMeasure_pkey] PRIMARY KEY CLUSTERED ([UnitId]),
    CONSTRAINT [UQ_UnitsOfMeasure_BusinessId_Code] UNIQUE NONCLUSTERED ([BusinessId], [Code]),
    CONSTRAINT [AK_UnitsOfMeasure_BusinessId_UnitId] UNIQUE NONCLUSTERED ([BusinessId], [UnitId]),
    CONSTRAINT [CK_UnitsOfMeasure_DecimalPlaces] CHECK ([DecimalPlaces] BETWEEN 0 AND 3),
    CONSTRAINT [UnitsOfMeasure_BusinessId_fkey]
        FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses]([BusinessId]) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMIT TRAN;
END TRY
BEGIN CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRAN;
THROW;
END CATCH
